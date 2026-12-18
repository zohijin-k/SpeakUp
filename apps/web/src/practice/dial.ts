import { formatClock } from '../clock';

export function updateDial(seconds: number, total: number, label: string) {
  const dial = document.querySelector<HTMLElement>('.dial')!;
  const ratio = total > 0 ? Math.min(1, Math.max(0, seconds / total)) : 1;
  dial.style.setProperty('--progress', 360 * ratio + 'deg');
  dial.querySelector('time')!.textContent = formatClock(seconds);
  dial.querySelector('small')!.textContent = label;
}

// Sample the already authorized audio track locally. Never route input to speakers.
export function monitor(mic: MediaStream, signal: AbortSignal) {
  const wave = document.querySelector<HTMLElement>('.wave')!;
  const bars = Array.from({ length: 35 }, () => document.createElement('i'));
  let ctx: AudioContext | undefined;
  let timer = 0;
  function close() {
    clearInterval(timer);
    void ctx?.close();
    wave.replaceChildren();
  }
  try {
    ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(mic).connect(analyser);
    const buffer = new Float32Array(analyser.fftSize);
    wave.replaceChildren(...bars);
    timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(buffer);
      let peak = 0;
      for (const sample of buffer) peak = Math.max(peak, Math.abs(sample));
      const bar = bars.shift()!;
      bar.style.height = Math.max(8, Math.sqrt(peak) * 100) + '%';
      bars.push(bar);
      wave.append(bar);
    }, 100);
    signal.addEventListener('abort', close, { once: true });
  } catch {
    close();
  }
}
