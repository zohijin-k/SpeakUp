export function waveform(panel: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.id = 'waveform';
  canvas.width = 960;
  canvas.height = 240;
  canvas.setAttribute('aria-label', '마이크 음성 파형');
  panel.prepend(canvas);
  const ctx = canvas.getContext('2d')!;
  const peaks = new Array<number>(120).fill(0);
  let last = 0;
  return (samples?: Float32Array) => {
    const now = performance.now();
    if (samples?.length && now - last < 85) return;
    last = now;
    if (samples?.length) {
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      peaks.push(Math.sqrt(peak));
      peaks.shift();
    }
    ctx.clearRect(0, 0, 960, 240);
    ctx.fillStyle = '#4675d4';
    peaks.forEach((peak, i) => {
      const height = 4 + peak * 230;
      ctx.beginPath();
      ctx.roundRect(i * 8, 120 - height / 2, 5, height, 3);
      ctx.fill();
    });
  };
}
