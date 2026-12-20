import { requestDevices, deviceError } from '../practice/devices';
import { record } from '../recorder/canvas-record';
import { save, type Question, type Run, type Take } from './store';

export const asset = (name: string) => '/toeic/' + name;
export type Stage = 'direction' | 'preview' | 'intro' | 'listen' | 'prepare' | 'answer' | 'saving';
export type Tick = (q: Question, stage: Stage, seconds: number, play: number) => void;
const delayLimit = 400;
export function script(q: Question, mock: boolean) {
  const steps: { stage: Stage; audio?: string; duration?: number; play?: number }[] = [];
  if (mock && q.direction) steps.push({ stage: 'direction', audio: q.direction });
  if (q.preview || (!mock && q.sheet)) steps.push({ stage: 'preview', duration: q.preview || 45 });
  if (q.intro) steps.push({ stage: 'intro', audio: q.intro });
  if (q.audio) for (let i = 1; i <= q.plays; i++) steps.push({ stage: 'listen', audio: q.audio, play: i });
  steps.push({ stage: 'prepare', duration: q.prepare });
  return steps;
}
export async function preload(items: Question[], mock: boolean, ctx: AudioContext, signal: AbortSignal) {
  const buffers = new Map<string, AudioBuffer>();
  const files = new Set(items.flatMap((q) => script(q, mock).map((s) => s.audio)));
  await Promise.all(
    [...files].map(async (name) => {
      if (!name) return;
      const res = await fetch(asset(name), { signal });
      if (!res.ok) throw Error('질문 음원 로드 실패');
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      if (buffer.duration <= 0) throw Error('빈 질문 음원');
      buffers.set(name, buffer);
    }),
  );
  const pictures = await Promise.all(
    items
      .filter((q) => q.image)
      .map(async (q) => {
        const img = new Image();
        img.src = asset(q.image!);
        await img.decode();
        return img;
      }),
  );
  return { buffers, pictures };
}

export class Session {
  private control = new AbortController();
  private ctx?: AudioContext;
  private active = false;
  private closing?: { stage: Stage; done: () => void };
  private reason = '';
  private run: Run;
  private items: Question[];
  private tick: Tick;
  constructor(items: Question[], mock: boolean, timed: boolean, tick: Tick) {
    this.items = items;
    this.tick = tick;
    this.run = {
      id: crypto.randomUUID(),
      created: Date.now(),
      mode: mock ? 'mock' : 'drill',
      timed: mock || timed,
      questions: items.map((q) => q.id),
      takes: [],
      complete: false,
      reason: '새로고침 또는 창 종료',
    };
  }
  // A drill may move on before the time is up. The mock exam keeps the timing of the test.
  next() {
    this.closing?.done();
  }
  stop() {
    if (this.closing?.stage === 'answer') this.next();
    else this.abort('사용자가 중단했습니다.');
  }
  abort(reason: string) {
    if (this.control.signal.aborted) return;
    this.reason = reason;
    this.control.abort(new Error(reason));
  }
  private async wait(q: Question, stage: Stage, duration: number, start = performance.now(), play = 0) {
    const signal = this.control.signal;
    signal.throwIfAborted();
    const end = start + duration * 1000;
    return new Promise<void>((resolve, reject) => {
      let timer = 0,
        previous = -1;
      const done = () => {
        clearTimeout(timer);
        this.closing = undefined;
        signal.removeEventListener('abort', done);
        if (signal.aborted) reject(signal.reason);
        else resolve();
      };
      if (this.run.mode === 'drill' && ['preview', 'prepare', 'answer'].includes(stage))
        this.closing = { stage, done };
      signal.addEventListener('abort', done, { once: true });
      const update = () => {
        const left = end - performance.now();
        if (left < -delayLimit && this.run.timed) {
          this.abort('타이머 지연으로 중단했습니다.');
          return;
        }
        const seconds = Math.ceil(this.run.timed ? left / 1000 : duration - left / 1000);
        if (seconds !== previous) {
          previous = seconds;
          this.tick(q, stage, seconds, play);
        }
        if (left <= 0) done();
        else timer = window.setTimeout(update, Math.min(80, left));
      };
      update();
    });
  }
  private async play(q: Question, stage: Stage, buffer: AudioBuffer, index: number) {
    const ctx = this.ctx!,
      signal = this.control.signal;
    signal.throwIfAborted();
    if (ctx.state !== 'running') throw Error('질문 재생이 일시 중단됐습니다.');
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    const start = performance.now();
    const complete = new Promise<void>((resolve, reject) => {
      const cancel = () => {
        node.stop();
        reject(signal.reason);
      };
      signal.addEventListener('abort', cancel, { once: true });
      node.onended = () => {
        signal.removeEventListener('abort', cancel);
        resolve();
      };
    });
    node.start();
    const check = window.setTimeout(() => this.abort('음원 재생 지연'), buffer.duration * 1000 + 1200);
    try {
      await Promise.all([complete, this.wait(q, stage, buffer.duration, start, index)]);
    } finally {
      clearTimeout(check);
      node.disconnect();
    }
  }
  async execute(onMic?: (mic: MediaStream, signal: AbortSignal) => void) {
    const signal = this.control.signal;
    const run = this.run;
    const mock = run.mode === 'mock';
    const leave = () => this.abort('화면 이탈로 중단했습니다.');
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && this.active) leave();
      },
      { signal },
    );
    for (const event of ['pagehide', 'workspaceleave', 'freeze'])
      window.addEventListener(event, leave, { signal });
    window.addEventListener('sessionexpired', (e) => this.active && e.preventDefault(), { signal });
    window.addEventListener(
      'beforeunload',
      (e) => {
        if (this.active) {
          e.preventDefault();
          e.returnValue = '';
        }
      },
      { signal },
    );
    try {
      let assets: Awaited<ReturnType<typeof preload>> | undefined;
      if (run.timed) {
        this.ctx = new AudioContext();
        await this.ctx.resume();
        const timeout = window.setTimeout(() => this.abort('자료 준비 시간 초과'), 30000);
        try {
          assets = await preload(this.items, mock, this.ctx, signal);
        } finally {
          clearTimeout(timeout);
        }
      }
      signal.throwIfAborted();
      await save(run);
      const { mic } = await requestDevices('voice', signal, () => this.abort('마이크 연결이 끊겼습니다.'));
      onMic?.(mic, signal);
      const input = mic.getAudioTracks()[0];
      input.addEventListener('mute', () => this.abort('마이크 입력이 중단됐습니다.'), { signal });
      this.active = true;
      if (document.hidden || input.muted) throw Error('활성 화면과 마이크를 확인하세요.');
      for (const q of this.items) {
        if (run.timed)
          for (const step of script(q, mock)) {
            if (step.audio) await this.play(q, step.stage, assets!.buffers.get(step.audio)!, step.play || 0);
            else await this.wait(q, step.stage, step.duration!);
          }
        signal.throwIfAborted();
        const writer = record({ mode: 'voice' }, mic, signal, (e) => this.abort(e.message));
        const start = performance.now();
        await this.wait(q, 'answer', run.timed ? q.seconds : 600, start);
        const elapsed = performance.now() - start;
        const finished = writer.finish();
        this.tick(q, 'saving', 0, 0);
        const { media } = await finished;
        signal.throwIfAborted();
        if (!media.size || elapsed < 250) throw Error('녹음이 너무 짧습니다.');
        const take: Take = {
          id: crypto.randomUUID(),
          question: q.id,
          elapsed: Math.round(elapsed),
          bytes: media.size,
        };
        const last = run.takes.length + 1 === this.items.length;
        const next = { ...run, takes: [...run.takes, take], complete: last, reason: last ? '' : run.reason };
        await save(next, take, media);
        Object.assign(run, next);
      }
    } catch (error) {
      run.complete = false;
      run.reason = this.reason || deviceError(error, 'voice');
      await save(run).catch(() => {
        run.reason = '브라우저 저장 공간을 확인하세요.';
      });
    } finally {
      this.active = false;
      this.control.abort();
      void this.ctx?.close();
    }
    return run;
  }
}
