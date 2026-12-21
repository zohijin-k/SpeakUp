import { resumeMockFor } from '../mock-interview';
import { formatClock } from '../clock';
import type { Mode } from './mode';
import { scoped, getActiveUser, listAgentMessages, listRemoteSessions, saveAgentMessage } from '../app-api';
import { getCompletedSessions, onInterviewErased, type LiveCoachingEvent } from '../session-store';
import type { LiveHudResponse } from '../ws/client';
import type { VisionFrame } from '../signals/compute';
import { context, SCENARIO_MAP } from './context';
import {
  SilenceTrigger,
  GazeTrigger,
  SmileAbsenceTrigger,
  MotionAbsenceTrigger,
  FillerTrigger,
  SpeechRateTrigger,
  ContentTrigger,
  countFillers,
  type TriggerEvent,
  type TriggerKind,
} from '../agent/triggers';
import {
  AgentDispatcher,
  VisionContextBuffer,
  TranscriptBuffer,
  type MultimodalContext,
} from '../agent/dispatcher';

type SpeechRecognitionAlternativeLike = {
  transcript: string;
  confidence: number;
};

type SpeechRecognitionResultLike = {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
};

type SpeechRecognitionEventLike = Event & {
  resultIndex: number;
  results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionErrorEventLike = Event & {
  error: string;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const agentFeed = document.getElementById('agent-chat-feed') as HTMLElement | null;
const agentForm = document.getElementById('agent-chat-form') as HTMLFormElement | null;
const agentInput = document.getElementById('agent-chat-input') as HTMLInputElement | null;
const agentState = document.getElementById('agent-state') as HTMLElement | null;
const agentSessionList = document.getElementById('agent-session-list') as HTMLElement | null;
const agentVoiceToggle = document.getElementById('agent-voice-toggle') as HTMLButtonElement | null;
const liveCoachToast = document.getElementById('live-coach-toast') as HTMLElement | null;
const liveCoachTime = document.getElementById('live-coach-time') as HTMLElement | null;
const liveCoachMessage = document.getElementById('live-coach-message') as HTMLElement | null;
const hudCards = {
  wpm: document.querySelector<HTMLElement>('[data-hud-card="wpm"]'),
  filler: document.querySelector<HTMLElement>('[data-hud-card="filler"]'),
  silence: document.querySelector<HTMLElement>('[data-hud-card="silence"]'),
};
const focusAxes = {
  verbal: document.querySelector<HTMLElement>('[data-live-axis="verbal"]'),
  prosody: document.querySelector<HTMLElement>('[data-live-axis="prosody"]'),
  nonverbal: document.querySelector<HTMLElement>('[data-live-axis="nonverbal"]'),
};

const FOCUS_LABELS = {
  wpm: ['말 속도', '전달력', '목소리 톤'],
  filler: ['필러 표현', '논리 흐름', '전달력'],
  silence: ['침묵 구간', '말 속도', '목소리 톤'],
  verbal: ['논리 흐름', '필러 표현', '전달력'],
  prosody: ['말 속도', '침묵 구간', '목소리 톤'],
  nonverbal: ['시선 처리', '자세', '표정', '제스처', '자신감'],
  gaze: ['시선 처리', '자신감'],
  posture: ['자세', '자신감'],
  expression: ['표정', '자신감'],
  gesture: ['제스처', '자신감'],
} as const;
// The learner was promised coaching only on the items they chose.
const TRIGGER_FOCUS: Record<TriggerKind, keyof typeof FOCUS_LABELS> = {
  silence: 'silence',
  gaze: 'gaze',
  smile_absence: 'expression',
  motion_absence: 'gesture',
  filler: 'filler',
  speech_rate: 'wpm',
  content: 'verbal',
};
const AGENT_STT_CHUNK_MS = 4500;

type RealtimeFocusKey = keyof typeof FOCUS_LABELS;

export function createCoaching(mode: Mode, goals: string[], signal: AbortSignal) {
  const { sessionId: remoteSessionId, scenario, project: projectName, situation: situationName } = context;
  const focusSet = new Set(goals);
  const silenceTrigger = new SilenceTrigger();
  const gazeTrigger = new GazeTrigger();
  const smileAbsenceTrigger = new SmileAbsenceTrigger();
  const motionAbsenceTrigger = new MotionAbsenceTrigger();
  const fillerTrigger = new FillerTrigger();
  const speechRateTrigger = new SpeechRateTrigger();
  const contentTrigger = new ContentTrigger();
  const visionContextBuffer = new VisionContextBuffer();
  const transcriptBuffer = new TranscriptBuffer();
  let fillerTotal = 0;
  let agentDispatcher: AgentDispatcher | null = null;

  const liveCoachingEvents: LiveCoachingEvent[] = [];
  let currentSessionSeconds = 0;
  let liveCoachToastTimer = 0;
  let agentVoiceEnabled = localStorage.getItem(scoped('speakup-agent-voice')) === 'true';
  let speechRecognition: SpeechRecognitionLike | null = null;
  let speechAgentListening = false;
  let speechChunkRecorder: MediaRecorder | null = null;
  let speechChunkTimer = 0;
  let speechChunkSource: MediaStream | null = null;
  let speechChunkIndex = 0;
  // Device teardown must not cancel an upload during normal stop.
  const uploads = new AbortController();
  const pending = new Set<Promise<void>>();
  let finishing = false;
  function upload(blob: Blob, source: MediaStream) {
    const request = transcribeAgentAudioChunk(blob, source)
      .catch((err) => console.warn('[agent] speech chunk handling failed', err))
      .finally(() => pending.delete(request));
    pending.add(request);
    return request;
  }
  async function finishListening() {
    finishing = true;
    const cancel = () => uploads.abort();
    for (const event of ['workspaceleave', 'pagehide'])
      window.addEventListener(event, cancel, { signal: uploads.signal });
    const recorder = speechChunkRecorder;
    const finalChunk =
      recorder &&
      new Promise<void>((resolve) => recorder.addEventListener('stop', () => resolve(), { once: true }));
    stopSpeechAgentListening();
    // The original media is persisted concurrently. Never stall navigation
    // indefinitely for a best-effort live transcript.
    let timer = 0;
    const drain = async () => {
      await finalChunk;
      await Promise.all(pending);
    };
    await Promise.race([
      drain(),
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, 5000);
      }),
    ]);
    clearTimeout(timer);
    cancel();
  }
  let lastSpokenTranscriptKey = '';
  // Track the most recent silence reading for the dispatcher's multimodal context.
  let lastSilenceSeconds = 0;

  function focusEnabled(key: RealtimeFocusKey): boolean {
    if (focusSet.size === 0) return true;
    return FOCUS_LABELS[key].some((label) => focusSet.has(label));
  }

  function coach(event: TriggerEvent | null) {
    if (event && focusEnabled(TRIGGER_FOCUS[event.kind])) agentDispatcher?.submit(event);
  }

  // The server has no transcript during a recording, so these cards follow the local one.
  function showPace() {
    if (!focusEnabled('wpm')) return;
    const wpm = estimateRecentWpm();
    if (wpm === null) setHudCard('wpm', '—', 0, 'idle');
    else setHudCard('wpm', Math.round(wpm) + ' WPM', Math.min(100, wpm / 2.4), wpm > 170 ? 'warn' : 'idle');
  }
  function showFillers() {
    if (!focusEnabled('filler')) return;
    const heard = transcriptBuffer.recent() || fillerTotal;
    setHudCard('filler', heard ? fillerTotal + '회' : '—', Math.min(100, fillerTotal * 20), 'idle');
  }

  function applyFocusVisibility(): void {
    const hudMap: Record<keyof typeof hudCards, keyof typeof FOCUS_LABELS> = {
      wpm: 'wpm',
      filler: 'filler',
      silence: 'silence',
    };
    Object.entries(hudMap).forEach(([cardKey, focusKey]) => {
      const card = hudCards[cardKey as keyof typeof hudCards];
      if (card) card.hidden = !focusEnabled(focusKey);
    });
    const axisMap: Record<keyof typeof focusAxes, keyof typeof FOCUS_LABELS> = {
      verbal: 'verbal',
      prosody: 'prosody',
      nonverbal: 'nonverbal',
    };
    Object.entries(axisMap).forEach(([axisKey, focusKey]) => {
      const row = focusAxes[axisKey as keyof typeof focusAxes];
      if (row) row.hidden = !focusEnabled(focusKey);
    });
  }

  function setAgentState(label: string): void {
    if (agentState) agentState.textContent = label;
  }

  function syncAgentVoiceToggle(): void {
    if (!agentVoiceToggle) return;
    agentVoiceToggle.setAttribute('aria-pressed', String(agentVoiceEnabled));
    const label = agentVoiceToggle.querySelector('span');
    if (label) label.textContent = agentVoiceEnabled ? '음성 켜짐' : '음성 꺼짐';
  }

  function speakAgentReply(content: string): void {
    if (!agentVoiceEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = 'ko-KR';
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  }

  function showLiveCoachToast(content: string, sessionT: number): void {
    if (!liveCoachToast || !liveCoachMessage || !liveCoachTime) return;
    liveCoachTime.textContent = formatClock(sessionT);
    liveCoachMessage.textContent = content;
    liveCoachToast.hidden = false;
    liveCoachToast.classList.add('is-visible');
    window.clearTimeout(liveCoachToastTimer);
    liveCoachToastTimer = window.setTimeout(() => {
      liveCoachToast.classList.remove('is-visible');
      window.setTimeout(() => {
        if (!liveCoachToast.classList.contains('is-visible')) liveCoachToast.hidden = true;
      }, 180);
    }, 2800);
  }

  function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
    const speechWindow = window as typeof window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
  }

  function appendAgentMessage(
    role: 'agent' | 'user' | 'system',
    content: string,
    t: number | null = null,
    metadata: Record<string, unknown> = {},
    persist = true,
  ): void {
    if (!agentFeed || signal.aborted) return;
    const bubble = document.createElement('div');
    bubble.className = `agent-bubble is-${role}`;
    if (typeof t === 'number') {
      const time = document.createElement('span');
      time.textContent = formatClock(t);
      bubble.appendChild(time);
    }
    const paragraph = document.createElement('p');
    paragraph.textContent = content;
    bubble.appendChild(paragraph);
    agentFeed.appendChild(bubble);
    agentFeed.scrollTop = agentFeed.scrollHeight;
    if (remoteSessionId && persist) {
      void saveAgentMessage({ session_id: remoteSessionId, role, content, t, metadata }).catch((err) => {
        console.warn('[agent] message save failed', err);
      });
    }
  }

  // Snapshot helper — builds the multimodal context that we attach to every
  // dispatcher call. Kept here (not in dispatcher.ts) because it needs to read
  // browser-scoped state: the transcript buffer, current silence, focus goals.
  function buildMultimodalContext(event: TriggerEvent): MultimodalContext {
    const vision = visionContextBuffer.snapshot();
    // For content triggers, the "thing to evaluate" is the segment that fired
    // the trigger. For other trigger kinds (silence/gaze/...), there's no single
    // sentence under the microscope — we still pass current_utterance so the
    // LLM has the latest line for situational awareness, but the focus is on
    // the trigger itself.
    const currentFromTrigger =
      event.kind === 'content' && typeof event.payload.segment === 'string'
        ? (event.payload.segment as string)
        : '';
    const current = currentFromTrigger || transcriptBuffer.currentUtterance();
    const previous = transcriptBuffer.previousUtterances();
    return {
      recent_transcript: transcriptBuffer.recent(),
      previous_utterances: previous,
      current_utterance: current,
      wpm: estimateRecentWpm(),
      speech_windows: transcriptBuffer.measured(currentSessionSeconds),
      filler_count_total: fillerTotal,
      recent_fillers: fillerTrigger['recentFillers']?.slice?.(-5) ?? [],
      gaze_fixation_ratio_avg: vision.gaze_fixation_ratio_avg,
      head_yaw_deg_avg: vision.head_yaw_deg_avg,
      smile_intensity_avg: vision.smile_intensity_avg,
      expression_change_rate_avg: vision.expression_change_rate_avg,
      hand_velocity_max_avg: vision.hand_velocity_max_avg,
      posture_sway_avg: vision.posture_sway_avg,
      current_silence_seconds: lastSilenceSeconds > 0.5 ? lastSilenceSeconds : null,
      session_elapsed_s: currentSessionSeconds,
      recent_agent_messages: agentDispatcher?.recentMessages() ?? [],
    };
  }

  function estimateRecentWpm(): number | null {
    const windows = transcriptBuffer.measured(currentSessionSeconds);
    const span = windows.reduce((sum, w) => sum + w.seconds, 0);
    const words = windows.reduce((sum, w) => sum + w.text.split(/\s+/).length, 0);
    return span >= 8 && words >= 6 ? (words * 60) / span : null;
  }

  function onAgentFeedback(message: string, t: number, kind: TriggerKind, tone: string | null) {
    appendAgentMessage('agent', message, t, { kind: 'agent_feedback', trigger: kind, tone });
    speakAgentReply(message);
    showLiveCoachToast(message, t);
    liveCoachingEvents.push({
      id: `agent_${kind}_${Math.floor(t * 1000)}`,
      t,
      duration_s: 0,
      axis: triggerToAxis(kind),
      key: kind,
      level: tone === 'critique' ? 'warn' : tone === 'praise' ? 'info' : 'info',
      title: kind,
      message,
      impact: tone === 'critique' ? -1 : tone === 'praise' ? 1 : 0,
      metadata: { source: 'agent_dispatcher', tone },
    });
  }

  function triggerToAxis(kind: TriggerKind): string {
    switch (kind) {
      case 'silence':
      case 'speech_rate':
        return 'delivery';
      case 'gaze':
        return 'gaze';
      case 'smile_absence':
        return 'expression';
      case 'motion_absence':
        return 'gesture';
      case 'filler':
        return 'delivery';
      case 'content':
        return 'logic';
      default:
        return 'overall';
    }
  }

  // Final STT segment arrived → log it to the chat, push into the transcript +
  // speech-rate buffers, count fillers, then let the content trigger decide if
  // it wants to fire an LLM round.
  function handleSpokenText(text: string, confidence: number | null, seconds: number): void {
    // Paused = no recording + no coaching. Drop the segment entirely; the next
    // resume will re-arm STT and the user will see the timer pick back up.
    if (!speechAgentListening) return;
    const transcript = text.replace(/\s+/g, ' ').trim();
    if (transcript.length < 2) return;
    const transcriptKey = transcript.replace(/[\s.,!?！？。]/g, '').toLowerCase();
    if (!transcriptKey || transcriptKey === lastSpokenTranscriptKey) return;
    lastSpokenTranscriptKey = transcriptKey;
    const sessionT = currentSessionSeconds || 0;
    if (/[?？]$|(?:어떤가요|어떻게.+까요|알려\s*주세요|평가해\s*주세요)[.。]?$/.test(transcript)) {
      const accepted = agentDispatcher?.submit({
        kind: 'content',
        t: sessionT,
        payload: { manual: true, segment: transcript, source: 'speech' },
      });
      if (accepted)
        appendAgentMessage('user', transcript, sessionT, {
          kind: 'manual_question',
          source: 'speech',
          confidence,
        });
      return;
    }
    appendAgentMessage('user', transcript, sessionT, {
      kind: 'spoken_transcript',
      confidence,
    });
    transcriptBuffer.add(transcript, sessionT, seconds);
    speechRateTrigger.addUtterance(transcript, sessionT, seconds);

    // Filler counting — feed each match into the trigger so it can fire on
    // the next 5/10/15... threshold.
    const { count, matched } = countFillers(transcript);
    if (count > 0) {
      fillerTotal += count;
      matched.forEach((term) => fillerTrigger.noteFiller(term));
      coach(fillerTrigger.evaluate(fillerTotal, sessionT));
    }

    // Speech rate — evaluate after the utterance is in the buffer.
    showPace();
    showFillers();
    coach(speechRateTrigger.evaluate(sessionT));

    // Content — LLM decides whether this utterance is worth a remark.
    coach(contentTrigger.evaluate(transcript, sessionT));
  }

  function chooseAgentAudioMimeType(): string {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
  }

  async function transcribeAgentAudioChunk(blob: Blob, source: MediaStream): Promise<void> {
    if (blob.size < 1000) return;
    const form = new FormData();
    form.append('audio', blob, `agent-speech-${speechChunkIndex}.webm`);
    form.append('language', 'ko');
    const response = await fetch('/transcribe', {
      method: 'POST',
      body: form,
      signal: AbortSignal.any([uploads.signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) {
      console.warn('[agent] speech chunk transcribe failed', response.status);
      return;
    }
    const payload = (await response.json().catch(() => ({}))) as {
      full_text?: string;
      text?: string;
      duration_s?: number;
    };
    const transcript = String(payload.full_text || payload.text || '').trim();
    if (transcript && speechAgentListening && source === speechChunkSource)
      handleSpokenText(transcript, null, payload.duration_s ?? 0);
  }

  function scheduleAgentAudioChunk(): void {
    if (!speechAgentListening || !speechChunkSource) return;
    const chunks: Blob[] = [];
    const mimeType = chooseAgentAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(speechChunkSource, mimeType ? { mimeType } : undefined);
    } catch {
      setAgentState('텍스트 질문 대기');
      return;
    }
    speechChunkRecorder = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const source = speechChunkSource;
    recorder.onstop = () => {
      if (speechChunkRecorder !== recorder || (!speechAgentListening && !finishing)) return;
      speechChunkRecorder = null;
      const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
      speechChunkIndex += 1;
      void upload(blob, source).finally(() => {
        if (speechAgentListening && source === speechChunkSource) {
          speechChunkTimer = window.setTimeout(scheduleAgentAudioChunk, 250);
        }
      });
    };
    try {
      recorder.start();
      speechChunkTimer = window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, AGENT_STT_CHUNK_MS);
    } catch (err) {
      console.warn('[agent] speech chunk recorder start failed', err);
      setAgentState('텍스트 질문 대기');
    }
  }

  function startBackendSpeechAgentListening(stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks().filter((track) => track.readyState === 'live');
    if (audioTracks.length === 0 || typeof MediaRecorder === 'undefined') {
      setAgentState('텍스트 질문 대기');
      return;
    }
    speechAgentListening = true;
    speechChunkIndex = 0;
    speechChunkSource = new MediaStream(audioTracks);
    setAgentState('듣는 중');
    scheduleAgentAudioChunk();
  }

  function startSpeechAgentListening(stream: MediaStream): void {
    const Recognition = mode === 'camera' ? getSpeechRecognitionConstructor() : null;
    if (!Recognition) {
      startBackendSpeechAgentListening(stream);
      return;
    }

    speechAgentListening = true;
    speechRecognition?.abort();
    const recognition = new Recognition();
    speechRecognition = recognition;
    recognition.lang = 'ko-KR';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setAgentState('듣는 중');
    let segmentStart = currentSessionSeconds;
    recognition.onresult = (event) => {
      if (speechRecognition !== recognition) return;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result.isFinal || result.length === 0) continue;
        const best = result[0];
        const seconds = currentSessionSeconds - segmentStart;
        segmentStart = currentSessionSeconds;
        handleSpokenText(best.transcript, Number.isFinite(best.confidence) ? best.confidence : null, seconds);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === 'no-speech') return;
      if (speechRecognition !== recognition || !speechAgentListening) return;
      recognition.onend = null;
      speechRecognition = null;
      startBackendSpeechAgentListening(stream);
    };
    recognition.onend = () => {
      if (!speechAgentListening) return;
      window.setTimeout(() => {
        if (speechAgentListening && speechRecognition === recognition) startSpeechAgentListening(stream);
      }, 350);
    };

    try {
      recognition.start();
    } catch (err) {
      recognition.onend = null;
      speechRecognition = null;
      startBackendSpeechAgentListening(stream);
    }
  }

  function stopSpeechAgentListening(): void {
    speechAgentListening = false;
    window.clearTimeout(speechChunkTimer);
    speechChunkTimer = 0;
    if (speechChunkRecorder && speechChunkRecorder.state !== 'inactive') {
      try {
        speechChunkRecorder.stop();
      } catch (err) {
        console.warn('[agent] speech chunk recorder stop failed', err);
      }
    }
    if (!finishing) speechChunkRecorder = null;
    speechChunkSource = null;
    if (!speechRecognition) return;
    const recognition = speechRecognition;
    speechRecognition = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch (err) {
      console.warn('[agent] speech recognition stop failed', err);
    }
  }

  // (Old realtime-coaching engine + nudgeAgent removed — replaced by the new
  //  trigger evaluators + AgentDispatcher pipeline above.)

  async function hydrateAgentPanel(): Promise<void> {
    const focusText = goals.length ? goals.join(', ') : '전체';
    if (remoteSessionId) {
      try {
        const messages = await listAgentMessages(remoteSessionId);
        if (signal.aborted) return;
        if (messages.length > 0 && agentFeed) {
          const chatMessages = messages.filter((message) => {
            const kind = (message.metadata as { kind?: string } | undefined)?.kind;
            return (
              !kind ||
              kind === 'manual_question' ||
              kind === 'manual_answer' ||
              kind === 'agent_feedback' ||
              kind === 'session_ready' ||
              kind === 'spoken_transcript' ||
              kind === 'spoken_answer'
            );
          });
          if (chatMessages.length > 0) {
            agentFeed.innerHTML = '';
            chatMessages.slice(-30).forEach((message) => {
              appendAgentMessage(message.role, message.content, message.t, message.metadata, false);
            });
            return;
          }
        }
      } catch (err) {
        console.warn('[agent] messages load failed', err);
      }
    }
    appendAgentMessage(
      'agent',
      `세션을 준비했습니다. ${focusText}에 대해 궁금한 점을 물어보면 바로 답할게요.`,
      null,
      { kind: 'session_ready' },
    );
  }

  agentDispatcher = new AgentDispatcher({
    sessionId: remoteSessionId,
    scenario: scenario,
    get situation() {
      const asked = context.question.current();
      return asked ? `면접 질문 「${asked.text}」에 대한 답변` : situationName || projectName;
    },
    focusGoals: goals,
    getContext: buildMultimodalContext,
    onFeedback: onAgentFeedback,
    onError: (message) => {
      if (signal.aborted) return;
      appendAgentMessage('system', message, null, {}, false);
      // The chat panel is collapsed by default. Keep the notice out of saved feedback and TTS.
      if (document.body.dataset.state === 'recording') showLiveCoachToast(message, currentSessionSeconds);
    },
  });
  signal.addEventListener(
    'abort',
    () => {
      if (!finishing) uploads.abort();
      stopSpeechAgentListening();
      window.clearTimeout(liveCoachToastTimer);
      if (liveCoachToast) liveCoachToast.hidden = true;
      setAgentState('대기 중');
      agentDispatcher?.reset();
      window.speechSynthesis?.cancel();
    },
    { once: true },
  );

  agentForm?.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const text = agentInput?.value.trim();
      if (!text) return;

      // Route manual questions through the same dispatcher as the realtime triggers
      // — kind 'content' makes the LLM treat it as a one-off utterance to react to.
      // Dispatcher will inject the multimodal context so the model still sees what
      // the user has been doing nonverbally.
      const accepted = agentDispatcher?.submit({
        kind: 'content',
        t: currentSessionSeconds,
        payload: { segment: text, manual: true },
      });
      if (!accepted) return;
      appendAgentMessage('user', text, null, { kind: 'manual_question' });
      if (agentInput) agentInput.value = '';
    },
    { signal },
  );

  agentVoiceToggle?.addEventListener(
    'click',
    () => {
      agentVoiceEnabled = !agentVoiceEnabled;
      localStorage.setItem(scoped('speakup-agent-voice'), String(agentVoiceEnabled));
      if (!agentVoiceEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      syncAgentVoiceToggle();
    },
    { signal },
  );

  function setHudCard(
    key: keyof typeof hudCards,
    value: string,
    meterPct: number,
    tone: 'idle' | 'ok' | 'warn' | 'critical' = 'idle',
  ): void {
    const card = hudCards[key];
    if (!card) return;
    const valueEl = card.querySelector<HTMLElement>('[data-hud-value]');
    const meterEl = card.querySelector<HTMLElement>('.meter i');
    card.classList.remove('is-muted', 'is-ok', 'is-warn', 'is-critical');
    card.classList.add(
      tone === 'ok'
        ? 'is-ok'
        : tone === 'warn'
          ? 'is-warn'
          : tone === 'critical'
            ? 'is-critical'
            : 'is-muted',
    );
    if (valueEl) valueEl.textContent = value;
    if (meterEl) meterEl.style.width = `${Math.max(0, Math.min(100, meterPct))}%`;
  }

  function resetHudCards(): void {
    setHudCard('wpm', '—', 0, 'idle');
    setHudCard('filler', '—', 0, 'idle');
    setHudCard('silence', '—', 0, 'idle');
  }

  function setFocusAxis(key: keyof typeof focusAxes, score: number | null): void {
    const row = focusAxes[key];
    if (!row) return;
    const fill = row.querySelector<HTMLElement>('.axis-fill');
    const scoreEl = row.querySelector<HTMLElement>('.axis-score');
    if (score == null) {
      if (fill) fill.style.width = '0%';
      if (scoreEl) scoreEl.textContent = '—';
      return;
    }
    const clamped = Math.round(Math.max(0, Math.min(100, score)));
    if (fill) fill.style.width = `${clamped}%`;
    if (scoreEl) scoreEl.textContent = `${clamped}`;
  }

  function resetFocusAxes(): void {
    setFocusAxis('verbal', null);
    setFocusAxis('prosody', null);
    setFocusAxis('nonverbal', null);
  }

  function parseHudNumber(text: string): number | null {
    const match = text.match(/(\d+(?:\.\d+)?)/);
    return match ? Number(match[1]) : null;
  }

  function syncHudFromResponse(payload: LiveHudResponse, recording: boolean): void {
    if (!recording) return;
    const byKind = new Map(payload.signals.map((signal) => [signal.kind, signal]));
    const wpmSignal = byKind.get('wpm_very_high') ?? byKind.get('wpm_high');
    let verbalScore = 86;
    if (wpmSignal) {
      const wpm = parseHudNumber(wpmSignal.text) ?? 0;
      const tone = wpmSignal.level === 'critical' ? 'critical' : 'warn';
      if (focusEnabled('wpm')) {
        setHudCard('wpm', `${Math.round(wpm)} WPM`, Math.min(100, (wpm / 240) * 100), tone);
      }
      verbalScore -= wpmSignal.level === 'critical' ? 34 : 18;
    } else showPace();

    const fillerSignal = byKind.get('filler_burst');
    if (fillerSignal) {
      const count = parseHudNumber(fillerSignal.text) ?? 0;
      const tone = fillerSignal.level === 'critical' ? 'critical' : 'warn';
      if (focusEnabled('filler')) {
        setHudCard('filler', `${Math.round(count)}회`, Math.min(100, count * 20), tone);
      }
      verbalScore -= fillerSignal.level === 'critical' ? 28 : 14;
    } else showFillers();
    if (focusEnabled('verbal') && (wpmSignal || fillerSignal)) setFocusAxis('verbal', verbalScore);
  }

  applyFocusVisibility();
  syncAgentVoiceToggle();
  resetHudCards();
  resetFocusAxes();
  void hydrateAgentPanel();

  return {
    events: liveCoachingEvents,
    listen: startSpeechAgentListening,
    pause: stopSpeechAgentListening,
    finish: finishListening,
    hud: (payload: LiveHudResponse) => syncHudFromResponse(payload, speechAgentListening),
    time(t: number) {
      currentSessionSeconds = t;
    },
    vision(frame: VisionFrame) {
      if (!frame.tracked) {
        gazeTrigger.reset();
        smileAbsenceTrigger.start(frame.t);
        motionAbsenceTrigger.start(frame.t);
        visionContextBuffer.reset();
        return;
      }
      visionContextBuffer.add(frame);
      for (const trigger of [gazeTrigger, smileAbsenceTrigger, motionAbsenceTrigger]) {
        if (trigger === motionAbsenceTrigger && !frame.hands_tracked) {
          motionAbsenceTrigger.start(frame.t);
          continue;
        }
        coach(trigger.evaluate(frame, frame.t));
      }
    },
    silence(silenceSeconds: number) {
      lastSilenceSeconds = silenceSeconds;
      const tone = silenceSeconds >= 4 ? 'critical' : silenceSeconds >= 2 ? 'warn' : 'idle';
      if (focusEnabled('silence'))
        setHudCard(
          'silence',
          silenceSeconds > 0.1 ? silenceSeconds.toFixed(1) + '초' : '짧음',
          Math.min(100, silenceSeconds * 25),
          tone,
        );
      if (focusEnabled('prosody'))
        setFocusAxis('prosody', silenceSeconds >= 4 ? 48 : silenceSeconds >= 2 ? 72 : 86);
      coach(silenceTrigger.evaluate(silenceSeconds, currentSessionSeconds));
    },
  };
}

onInterviewErased(() => {
  if (!document.body.classList.contains('mock-interview')) void hydrateSessionList();
});

export async function hydrateSessionList(): Promise<void> {
  if (!agentSessionList) return;
  const user = getActiveUser();
  if (!user) {
    agentSessionList.innerHTML = '<p>로그인 후 세션 목록을 볼 수 있습니다.</p>';
    return;
  }
  try {
    const sessions = await listRemoteSessions(user.id);

    agentSessionList.textContent = '';
    if (sessions.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = '저장된 세션이 없습니다.';
      agentSessionList.appendChild(empty);
      return;
    }
    const completed = getCompletedSessions();
    sessions.forEach((session) => {
      const url = new URL('practice.html', location.href);
      url.searchParams.set('sessionId', session.id);
      url.searchParams.set('project', session.interview ? 'AI 면접' : session.title);
      url.searchParams.set('type', session.scenario);
      url.searchParams.set('scenario', SCENARIO_MAP[session.scenario] || 'presentation');
      url.searchParams.set('goal', session.focus_goals.join(', '));
      const item = document.createElement('a');
      item.className = `agent-session-item${session.id === context.sessionId ? ' is-current' : ''}`;
      item.href = (session.interview && resumeMockFor(session.id, completed)) || url.toString();
      const title = document.createElement('strong');
      title.textContent = session.interview ? [session.interview.company, session.interview.role, '면접'].filter(Boolean).join(' ') : session.title;
      const focus = document.createElement('span');
      focus.textContent = session.focus_goals.join(', ') || '포커스 없음';
      item.append(title, focus);
      agentSessionList.appendChild(item);
    });
  } catch (err) {
    console.warn('[agent] sessions load failed', err);
    agentSessionList.innerHTML = '<p>세션 목록을 불러오지 못했습니다.</p>';
  }
}
