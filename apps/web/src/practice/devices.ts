import type { Mode } from './mode';

export async function requestDevices(mode: Mode, signal: AbortSignal, disconnected: () => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode !== 'voice' });
  const tracks = stream.getTracks();
  const release = () => tracks.forEach((t) => t.stop());
  if (signal.aborted) release();
  signal.throwIfAborted();
  signal.addEventListener('abort', release, { once: true });
  const mic = stream.getAudioTracks()[0];
  const camera = stream.getVideoTracks()[0];
  if (!mic || (mode !== 'voice') !== Boolean(camera) || tracks.some((t) => t.readyState !== 'live'))
    throw new Error('입력 장치를 확인해 주세요.');
  for (const track of tracks) track.addEventListener('ended', disconnected, { signal });
  return { mic: new MediaStream([mic]), camera };
}

export function deviceError(error: unknown, mode: Mode) {
  const input = mode === 'voice' ? '마이크' : '카메라 또는 마이크';
  if (error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name))
    return input + ' 권한이 거부됐어요. 사이트 설정에서 권한을 확인해 주세요.';
  return error instanceof Error ? error.message : input + ' 연결을 확인해 주세요.';
}
