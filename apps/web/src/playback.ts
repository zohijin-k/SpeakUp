// WebKit (Safari and the Mac app) advances a WebM/Opus recording made by its own MediaRecorder without
// producing any sound, although the same file decodes correctly. Play a WAV copy there instead. The
// stored recording is not changed, so this also covers answers recorded before the fix.
const webkit = 'GestureEvent' in window;
const rate = 24000;

function wav(samples: Float32Array) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const tag = (at: number, name: string) =>
    [...name].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, view.byteLength - 8, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}

/** The recording in a form this browser can play aloud. Falls back to the original if it cannot be decoded. */
export async function playable(blob: Blob): Promise<Blob> {
  if (!webkit || !blob.type.startsWith('audio/webm')) return blob;
  try {
    const decoder = new OfflineAudioContext(1, 1, rate);
    return wav((await decoder.decodeAudioData(await blob.arrayBuffer())).getChannelData(0));
  } catch {
    return blob;
  }
}
