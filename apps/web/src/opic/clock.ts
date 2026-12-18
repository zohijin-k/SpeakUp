export const duration = 40 * 60 * 1000;
export function remaining(start: number, now = Date.now()) {
  return Math.max(0, Math.min(duration, start + duration - now));
}
export function phase(start: number, answered: number, total: number, adjusted: boolean, now = Date.now()) {
  if (adjusted && answered === total) return 'complete';
  if (!remaining(start, now)) return 'expired';
  if (answered === 7 && !adjusted) return 'adjust';
  return answered < 7 ? 'first' : 'second';
}
