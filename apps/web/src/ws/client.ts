import type { VisionFrame } from '../signals/compute';

export interface ProsodyFrame {
  t_start: number;
  t_end: number;
  wpm?: number;
  word_count?: number;
  filler_count?: number;
  filler_terms?: string[];
  pause_seconds?: number;
  silence_seconds?: number;
  rms_mean?: number;
}

export interface AudioAnalysisResult {
  session_id?: string;
  full_transcript?: string;
  stt_segments?: unknown[];
  prosody_frames?: unknown[];
  elapsed_s?: number;
}

export interface LiveHudSignal {
  level: 'info' | 'warn' | 'critical';
  text: string;
  kind: string;
}

export interface LiveHudResponse {
  window_t_start: number;
  window_t_end: number;
  signals: LiveHudSignal[];
}

export interface AggregatorClient {
  start(sessionId: string, scenario?: string, focusGoals?: string[], attempt?: string, mode?: import('../practice/mode').Mode): Promise<void>;
  sendVision(frame: VisionFrame): void;
  sendProsody(frame: ProsodyFrame): void;
  end(audioResult?: AudioAnalysisResult | null): Promise<unknown>;
  close(): void;
}

export interface HudClient {
  connect(sid: string, attempt: string, onMessage: (payload: LiveHudResponse) => void): Promise<void>;
  close(): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorTextFromPayload(payload: unknown, status: number): string {
  if (isRecord(payload)) {
    if (typeof payload.detail === 'string') return payload.detail;
    if (typeof payload.error === 'string') return payload.error;
    if (typeof payload.body_preview === 'string') return payload.body_preview;
    const coachResponse = payload.coach_response;
    if (isRecord(coachResponse)) {
      if (typeof coachResponse.error === 'string') return coachResponse.error;
      if (typeof coachResponse.detail === 'string') return coachResponse.detail;
    }
  }
  return `리포트 생성 서버가 ${status} 상태를 반환했습니다.`;
}

export async function finalizeSession(
  sessionId: string,
  audioResult?: AudioAnalysisResult | null,
  httpBase = '',
  attempt = 'default',
  retry = false,
  prepare = false,
): Promise<unknown> {
  const body: Record<string, unknown> = { session_id: sessionId, attempt, retry, prepare };
  if (audioResult) {
    if (audioResult.stt_segments) body.stt_segments = audioResult.stt_segments;
    if (audioResult.prosody_frames) body.prosody_frames = audioResult.prosody_frames;
    if (audioResult.full_transcript) body.full_transcript = audioResult.full_transcript;
  }
  try {
    const r = await fetch(`${httpBase}/session/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { error: text };
      }
    }
    if (!r.ok) {
      throw new Error(errorTextFromPayload(payload, r.status));
    }
    return payload;
  } catch (e) {
    console.warn('[ws] session/end failed', e);
    if (e instanceof Error) throw e;
    throw new Error('분석 서버에 연결하지 못했습니다.');
  }
}

function channel(path: string) {
  let socket: WebSocket | undefined;
  let timer: number | undefined;
  function close() {
    clearTimeout(timer);
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
  }
  function open(sid: string, attempt: string, onMessage?: (value: LiveHudResponse) => void) {
    close();
    const url = new URL(path, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({ session_id: sid, attempt }).toString();
    const ws = (socket = new WebSocket(url));
    ws.onmessage = (e) => onMessage?.(JSON.parse(e.data));
    ws.onclose = () => {
      timer = window.setTimeout(() => open(sid, attempt, onMessage), 1000);
    };
  }
  function send(kind: string, data: unknown) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ kind, data }));
  }
  return { open, close, send };
}

export function createAggregatorClient(): AggregatorClient {
  const signals = channel('/ws/signals');
  let sessionId = '';
  let key = '';
  return {
    async start(sid, scenario = 'presentation', focus_goals = [], attempt = 'default', mode) {
      sessionId = sid;
      key = attempt;
      const response = await fetch('/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sid, scenario, focus_goals, attempt, mode }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('세션을 시작할 수 없습니다.');
      signals.open(sid, attempt);
    },
    sendVision: (frame) => signals.send('vision', frame),
    sendProsody: (frame) => signals.send('prosody', frame),
    end: (audio) => finalizeSession(sessionId, audio, '', key),
    close: signals.close,
  };
}

export function createHudClient(): HudClient {
  const hud = channel('/ws/hud');
  return {
    async connect(sid, attempt, onMessage) {
      hud.open(sid, attempt, onMessage);
    },
    close: hud.close,
  };
}
