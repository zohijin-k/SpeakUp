import type { Mode } from '../practice/mode';

// Only a camera attempt has a camera track in the recorder's input type.
type Source =
  | { mode: 'camera'; video: MediaStreamTrack }
  | { mode: 'avatar'; canvas: HTMLCanvasElement }
  | { mode: 'voice' };
export type Capture =
  { mode: 'avatar'; media: Blob; audio: Blob } | { mode: 'voice' | 'camera'; media: Blob; audio?: never };

function writer(stream: MediaStream, fail: (e: Error) => void) {
  const audio = stream.getVideoTracks().length === 0;
  // Prefer the cheaper real-time encoder when sharing the CPU with tracking and STT.
  const codecs = audio ? ['audio/webm;codecs=opus'] : ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus'];
  const mimeType = codecs.find((type) => MediaRecorder.isTypeSupported(type)) ?? (audio ? 'audio/webm' : 'video/webm');
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  let stopping = false;
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onerror = () => {
      const error = new Error('기록 중 오류가 발생했습니다.');
      reject(error);
      fail(error);
    };
    recorder.onstop = () => {
      if (!stopping) fail(new Error('기록이 예기치 않게 중단됐습니다.'));
      resolve(new Blob(chunks, { type: mimeType }));
      chunks.length = 0;
    };
  });
  // An async encoder failure can precede the user's stop action.
  void done.catch(() => {});
  return {
    start: () => recorder.start(1000),
    pause: () => recorder.pause(),
    resume: () => recorder.resume(),
    stop() {
      stopping = true;
      if (recorder.state !== 'inactive') recorder.stop();
      return done;
    },
  };
}

export function record(source: Source, mic: MediaStream, signal: AbortSignal, fail: (error: Error) => void) {
  const mode: Mode = source.mode;
  if (mic.getVideoTracks().length || mic.getAudioTracks().length !== 1) throw new Error('마이크 입력 오류');
  const tracks = mic.getAudioTracks();
  const video =
    source.mode === 'avatar'
      ? source.canvas.captureStream(30).getVideoTracks()[0]
      : source.mode === 'camera'
        ? source.video
        : undefined;
  if (mode !== 'voice' && !video) throw new Error('영상 기록을 시작할 수 없습니다.');
  if (mode === 'avatar') {
    signal.addEventListener('abort', () => video!.stop(), { once: true });
    video!.addEventListener('ended', () => fail(new Error('아바타 출력이 중단됐습니다.')), { signal });
  }
  const writers = [writer(new MediaStream(video ? [video, ...tracks] : tracks), fail)];
  // Separate mic-only track for Whisper. Never transcode the avatar recording for STT.
  if (mode === 'avatar') writers.push(writer(mic, fail));
  signal.addEventListener('abort', () => writers.forEach((w) => void w.stop()), { once: true });
  writers.forEach((w) => w.start());
  return {
    pause: () => writers.forEach((w) => w.pause()),
    resume: () => writers.forEach((w) => w.resume()),
    async finish(): Promise<Capture> {
      const [media, audio] = await Promise.all(writers.map((w) => w.stop()));
      if (!media.size || (mode === 'avatar' && !audio?.size)) throw new Error('기록된 데이터가 없습니다.');
      return mode === 'avatar' ? { mode, media, audio } : { mode, media };
    },
  };
}
