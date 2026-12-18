import { remaining, phase } from '../../../apps/web/src/opic/clock.ts';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
const start = Date.now();
console.log(
  'Wall clock controller only. No browser, capture or time overrides.',
  new Date(start).toISOString(),
);
for (let i = 0; i <= 12; i++) {
  await wait(Math.max(0, start + 200000 * i - Date.now()));
  const state = phase(start, Math.min(i, 11), 12, i > 7);
  console.log(Date.now() - start, remaining(start), state);
  assert.equal(state, i === 12 ? 'expired' : i < 7 ? 'first' : i === 7 ? 'adjust' : 'second');
}
