import { visit } from './preferences';
import { formatClock } from './clock';
import { scoped } from './app-api';
import { createCoaching, hydrateSessionList } from './practice/coaching';
import { context, mock } from './practice/context';
import { requestDevices, deviceError } from './practice/devices';
import { chooseMode, measuredGoals, modes, type Mode, type PracticeState } from './practice/mode';
import { waveform } from './practice/waveform';
import { record, type Capture } from './recorder/canvas-record';
import { captureStorage, setPendingAnalysis } from './session-store';
import { SilenceDetector } from './signals/silence';
import { createAggregatorClient, createHudClient } from './ws/client';

const panel = document.getElementById('live-panel')!;
const status = document.getElementById('status')!;
const start = document.querySelector<HTMLButtonElement>('#btn-start')!;
const pause = document.querySelector<HTMLButtonElement>('#btn-pause')!;
const stop = document.querySelector<HTMLButtonElement>('#btn-stop')!;
const badge = document.querySelector<HTMLElement>('.record-badge')!;
const timer = document.querySelector<HTMLElement>('.timer')!;
const recovery = document.getElementById('recovery')!;
const useVoice = document.getElementById('use-voice')!;
document.body.dataset.state = 'prepare';

async function practice(mode: Mode) {
  const attempt = crypto.randomUUID();
  const { sessionId, scenario, goals, interview, question, ...project } = context;
  const goal = measuredGoals(mode, goals);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const aggregator = createAggregatorClient();
  const hud = createHudClient();
  const coaching = mock ? null : createCoaching(mode, goal, signal);
  let deadline: number | undefined;
  let seconds = 0;
  const action = mode === 'voice' ? '녹음' : '녹화';
  let state: PracticeState = 'prepare';
  let frameId = 0;
  let detector: SilenceDetector | undefined;
  let recorder: ReturnType<typeof record>;
  let vision: Awaited<ReturnType<typeof import('./practice/vision').prepareVision>> | undefined;
  let started = 0,
    pausedAt = 0,
    lastVision = 0,
    lastAudio = 0;

  panel.querySelectorAll('video,canvas').forEach((n) => n.remove());
  const draw = mode === 'voice' ? waveform(panel) : null;
  draw?.();
  recovery.hidden = true;
  document.getElementById('retry')!.onclick = null;
  useVoice.onclick = null;
  timer.textContent = mock?.update(0) ?? '00:00';
  document.body.dataset.mode = mode;
  document.getElementById('mode-label')!.textContent = modes[mode].label + ' 모드';
  document.getElementById('focus-inline')!.replaceChildren(
    ...goal.map((g) => {
      const pill = document.createElement('span');
      pill.className = 'mini-pill';
      pill.textContent = g;
      return pill;
    }),
  );

  function transition(next: PracticeState, message: string) {
    state = next;
    question.lock(!['prepare', 'permission', 'initializing', 'ready', 'error'].includes(next));
    document.body.dataset.state = state;
    status.textContent = message;
    const active = state === 'recording' || state === 'paused';
    start.disabled = state !== 'ready';
    start.textContent = active ? action + ' 중' : action + ' 시작';
    pause.disabled = !!mock || !active;
    stop.disabled = !active;
    pause.textContent = state === 'paused' ? '재개' : '일시정지';
    stop.textContent = mock ? '답변 제출' : '종료 및 제출';
    // Green means ready to record only: never while preparing, paused or failed.
    badge.dataset.state =
      state === 'recording'
        ? 'recording'
        : state === 'saving' || state === 'analysis'
          ? 'done'
          : state === 'error'
            ? 'error'
            : state === 'ready'
              ? 'idle'
              : 'wait';
    badge.replaceChildren(
      document.createElement('span'),
      state === 'paused'
        ? '일시정지'
        : active
          ? action + ' 중'
          : state === 'error'
            ? '오류'
            : state === 'saving' || state === 'analysis'
              ? action + ' 완료'
              : state === 'ready'
                ? '대기 중'
                : '준비 중',
    );
  }

  function release() {
    lifetime.abort();
    cancelAnimationFrame(frameId);
    detector?.stop();
    hud.close();
    aggregator.close();
    clearTimeout(timeout);
    clearTimeout(deadline);
  }

  function fail(error: unknown) {
    if (signal.aborted) return;
    const prefix = state === 'initializing' ? '초기화 실패 · ' : '';
    release();
    showRecovery(prefix + deviceError(error, mode));
  }
  function showRecovery(message: string) {
    transition('error', message);
    recovery.hidden = false;
    useVoice.hidden = mode === 'voice';
    document.getElementById('retry')!.onclick = () => void practice(mode);
    if (mode !== 'voice') useVoice.onclick = () => void practice('voice');
  }
  const timeout = window.setTimeout(() => fail(new Error('장치 준비 시간을 초과했습니다.')), 60000);
  window.addEventListener('workspaceleave', release, { signal });
  window.addEventListener('pagehide', release, { signal });
  window.addEventListener(
    'sessionexpired',
    (e) => {
      if (['recording', 'paused', 'saving'].includes(state)) e.preventDefault();
    },
    { signal },
  );
  window.addEventListener(
    'beforeunload',
    (e) => {
      if (state === 'recording' || state === 'paused') {
        e.preventDefault();
        e.returnValue = '';
      }
    },
    { signal },
  );

  function tick(now: number) {
    if (signal.aborted) return;
    try {
      const elapsed = Math.max(0, (now - started) / 1000);
      const sampling = state === 'recording' && elapsed - lastVision >= 0.2;
      const result = vision?.update(now, sampling ? elapsed : undefined, state === 'paused');
      if (state === 'initializing' && (!result || result.ready)) {
        clearTimeout(timeout);
        transition('ready', mock ? '제한 시간이 끝나면 답변이 자동 제출돼요.' : '시작하면 실시간 코칭을 받을 수 있어요.');
      }
      if (state === 'recording') {
        timer.textContent = mock?.update(elapsed) ?? formatClock(elapsed);
        coaching?.time(elapsed);
        if (result?.frame) {
          aggregator.sendVision(result.frame);
          coaching?.vision(result.frame);
          lastVision = elapsed;
        }
        draw?.(detector!.waveform());
        if (elapsed - lastAudio >= 1) {
          const { silenceSeconds, rmsMean } = detector!.snapshot();
          aggregator.sendProsody({
            t_start: lastAudio,
            t_end: elapsed,
            silence_seconds: silenceSeconds,
            rms_mean: rmsMean,
          });
          coaching?.silence(silenceSeconds);
          detector!.resetWindow();
          lastAudio = elapsed;
        }
      }
      frameId = requestAnimationFrame(tick);
    } catch (e) {
      fail(e);
    }
  }

  async function save(capture: Capture, drained: Promise<void>) {
    const answered = question.current();
    const persist = captureStorage(capture, attempt);
    const audit = scoped('speakup-capture-' + attempt);
    const commit = async () => {
      transition('saving', '연습을 저장하고 있어요.');
      try {
        localStorage.setItem(audit, JSON.stringify({ mode, recording: 'complete', media: 'running' }));
        const stored = await persist();
        setPendingAnalysis({
          ...project,
          question: answered,
          mock: answered ? mock?.snapshot(seconds) : undefined,
          sessionGoals: goals,
          ...stored,
          sessionId,
          attempt,
          scenario,
          goal,
          source: 'live',
          stages: { recording: { status: 'complete' }, media: { status: 'complete' } },
          liveEvents: coaching?.events,
          createdAt: new Date().toISOString(),
        });
        localStorage.removeItem(audit);
        transition('analysis', '분석을 시작합니다.');
        await drained;
        location.href =
          'loading.html?' + new URLSearchParams({ session: sessionId, attempt, source: 'live' });
      } catch {
        try {
          localStorage.setItem(audit, JSON.stringify({ mode, recording: 'complete', media: 'failed' }));
        } catch {
          /* quota */
        }
        transition('error', '저장 공간을 확인하고 이 탭에서 다시 시도해 주세요.');
        stop.disabled = false;
        stop.textContent = '저장 다시 시도';
        stop.onclick = commit;
        if (!document.getElementById('rescue')) {
          const rescue = document.createElement('a');
          rescue.id = 'rescue';
          rescue.href = URL.createObjectURL(capture.media);
          rescue.download = attempt + '.' + modes[mode].media + '.webm';
          rescue.textContent = modes[mode].label + ' 파일 저장';
          stop.after(rescue);
        }
      }
    };
    await commit();
  }

  try {
    transition(
      'permission',
      mode === 'voice' ? '마이크 권한을 요청하고 있어요.' : '카메라와 마이크 권한을 요청하고 있어요.',
    );
    const { mic, camera } = await requestDevices(mode, signal, () =>
      fail(new Error('장치 연결이 끊겼습니다.')),
    );
    signal.throwIfAborted();
    transition(
      'initializing',
      mode === 'voice' ? '마이크 준비 중…' : '추적 모델 준비 중… 카메라 정면을 바라봐 주세요.',
    );
    if (mode !== 'voice') {
      const { prepareVision } = await import('./practice/vision');
      signal.throwIfAborted();
      vision = await prepareVision(mode, camera, panel, signal, fail);
    }
    signal.throwIfAborted();
    frameId = requestAnimationFrame(tick);
    start.onclick = async () => {
      if (state !== 'ready' || signal.aborted) return;
      transition('starting', '세션 시작 중…');
      try {
        await aggregator.start(sessionId, scenario, goal, attempt, mode);
        if (signal.aborted) return aggregator.close();
        if (coaching) await hud.connect(sessionId, attempt, coaching.hud);
        signal.throwIfAborted();
        const source = mode === 'voice' ? ({ mode } as const) : vision?.source;
        if (!source || source.mode !== mode) throw new Error('연습 모드와 기록 장치가 일치하지 않습니다.');
        recorder = record(source, mic, signal, fail);
        detector = new SilenceDetector(mic);
        detector.start();
        started = performance.now();
        if (mock) deadline = window.setTimeout(() => stop.click(), mock.limit * 1000);
        coaching?.listen(mic);
        transition('recording', action + ' 중');
      } catch (e) {
        fail(e);
      }
    };
    pause.onclick = () => {
      if (signal.aborted) return;
      try {
        if (state === 'recording') {
          recorder.pause();
          pausedAt = performance.now();
          coaching?.pause();
          transition('paused', '재개를 누르면 이어서 ' + action + '합니다.');
        } else if (state === 'paused') {
          recorder.resume();
          started += performance.now() - pausedAt;
          detector!.restartWindow();
          coaching?.listen(mic);
          transition('recording', action + ' 중');
        }
      } catch (e) {
        fail(e);
      }
    };
    stop.onclick = async () => {
      if (signal.aborted || (state !== 'recording' && state !== 'paused')) return;
      seconds = (performance.now() - started) / 1000;
      transition('stopping', action + ' 종료 중…');
      try {
        const result = recorder.finish();
        const drained = coaching?.finish() ?? Promise.resolve();
        release();
        await save(await result, drained);
      } catch (e) {
        release();
        showRecovery(deviceError(e, mode));
      }
    };
  } catch (e) {
    fail(e);
  }
}

visit('general');
if (!mock) void hydrateSessionList();
if (mock?.mode) {
  document.getElementById('mode-picker')!.hidden = true;
  void practice(mock.mode);
} else void chooseMode(
  new URLSearchParams(location.search).get('input') || localStorage.getItem(scoped('speakup-mode')),
).then(practice);
