// In the Mac app (WebKit) a WebM/Opus answer could play without any sound, although the same file decodes
// correctly. Play a WAV copy there instead. The stored recording is not changed, so this also covers
// answers recorded before the fix.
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

type WebKitPlayer = HTMLMediaElement & { audioTracks?: Iterable<{ enabled: boolean }> };
let output: AudioContext | undefined;

/**
 * Sound for a replay that keeps its original file: a video cannot be swapped for a WAV copy. The player
 * stays the clock, and its decoded sound follows it through Web Audio. Call the result with each recording
 * loaded into the player. Browsers that already play WebM aloud are left alone.
 */
export function soundtrack(player: HTMLMediaElement): (recording: Blob) => void {
  if (!webkit) return () => {};
  const ctx = (output ??= new AudioContext());
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  let sound: AudioBuffer | undefined;
  let node: AudioBufferSourceNode | undefined;
  let loading: Blob | undefined;
  let waiting = false;
  let from = 0;
  let since = 0;

  const stop = () => {
    node?.stop();
    node?.disconnect();
    node = undefined;
  };
  const follow = () => {
    stop();
    if (!sound || player.paused || player.seeking || player.currentTime >= sound.duration) return;
    node = ctx.createBufferSource();
    node.buffer = sound;
    node.playbackRate.value = player.playbackRate;
    node.connect(gain);
    from = player.currentTime;
    since = ctx.currentTime;
    node.start(0, from);
  };
  // The player's own audio can still reach the speakers, and Web Audio cannot see it. Heard together with
  // the decoded sound it echoes, so switch its track off rather than muting the player's controls.
  const single = () => {
    if (!sound) return;
    for (const track of (player as WebKitPlayer).audioTracks ?? []) track.enabled = false;
  };
  const level = () => {
    gain.gain.value = player.muted ? 0 : player.volume;
  };
  player.addEventListener('play', () => {
    void ctx.resume();
    if (!loading) return;
    // Do not let the picture run ahead of a long answer that is still being decoded.
    waiting = true;
    player.pause();
  });
  for (const event of ['playing', 'seeked', 'ratechange']) player.addEventListener(event, follow);
  for (const event of ['pause', 'waiting', 'seeking', 'ended', 'emptied']) player.addEventListener(event, stop);
  player.addEventListener('loadedmetadata', single);
  player.addEventListener('volumechange', level);
  player.addEventListener('timeupdate', () => {
    const at = from + (ctx.currentTime - since) * player.playbackRate;
    if (node && Math.abs(at - player.currentTime) > 0.05) follow();
  });
  level();

  return (recording) => {
    stop();
    sound = undefined;
    waiting = false;
    loading = undefined;
    if (!/^(audio|video)\/webm/.test(recording.type)) return;
    loading = recording;
    void recording
      .arrayBuffer()
      .then((data) => new OfflineAudioContext(1, 1, rate).decodeAudioData(data))
      .catch(() => undefined) // A video without a sound track still plays.
      .then((decoded) => {
        if (loading !== recording) return;
        loading = undefined;
        sound = decoded;
        single();
        if (waiting) void player.play().catch(() => {});
        waiting = false;
      });
  };
}
