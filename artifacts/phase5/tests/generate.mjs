import { plan, adjusted, preflight } from '../../../apps/web/src/opic/plan.ts';
import { remaining, phase } from '../../../apps/web/src/opic/clock.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const bank = JSON.parse(fs.readFileSync('artifacts/phase5/QUESTION_BANK.json'));
assert(bank.length >= 120);
for (const key of ['question_id', 'prompt', 'audio_asset'])
  assert.equal(new Set(bank.map((q) => q[key])).size, bank.length);
for (const q of bank) {
  assert.equal(q.expected_communicative_tasks.length, 2);
  assert(fs.statSync('apps/web/public' + q.audio_asset).size > 15000);
}
const topics = [...new Set(bank.slice(6).map((q) => q.topic))];
const stats = Array.from({ length: 6 }, () => ({ sum: 0, n: 0, versions: new Set() }));
let count12 = 0,
  hits = 0,
  recent = [],
  same = 0;
for (let i = 0; i < 1200; i++) {
  const level = (i % 6) + 1;
  const survey = [topics[i % 17], topics[(i + 5) % 17]];
  const seed = i * 1037 + 8912;
  const options = { level, survey, seed, recent };
  const first = preflight(bank, options);
  assert.deepEqual(first, plan(bank, options));
  assert.equal(first.length, 7);
  assert.equal(first[0].difficulty, level);
  for (const t of survey) {
    assert(first.some((q) => q.topic === t));
    hits++;
  }
  const delta = level === 1 ? 1 : level === 6 ? -1 : (Math.floor(i / 6) % 3) - 1;
  const more = plan(bank, options, first, delta);
  assert.deepEqual(more, plan(bank, options, first, delta));
  const all = [...first, ...more];
  const ids = all.map((q) => q.question_id);
  assert.equal(new Set(ids).size, all.length);
  assert.equal(all.length, level + delta < 4 ? 12 : 15);
  count12 += Number(all.length === 12);
  for (const j of [1, 4, 7, ...(all.length === 15 ? [10] : [])]) {
    assert.equal(all[j].cluster_id, all[j + 1].cluster_id);
    assert.equal(all[j].cluster_id, all[j + 2].cluster_id);
  }
  assert.equal(all.at(-2).cluster_id, all.at(-1).cluster_id);
  assert(!survey.includes(all.at(-1).topic));
  assert(new Set(all.map((q) => q.question_type)).size >= 4);
  if (
    delta &&
    JSON.stringify(more.map((q) => q.question_id)) ===
      JSON.stringify(plan(bank, options, first, 0).map((q) => q.question_id))
  )
    same++;
  recent = ids;
  const s = stats[level - 1];
  s.sum += first.reduce((sum, q) => sum + q.difficulty, 0);
  s.n += 7;
  s.versions.add(first.map((q) => q.question_id).join());
}
assert.equal(same, 0);
console.log({ count12, count15: 1200 - count12, hits, same });
console.log(stats.map((s) => ({ difficulty: s.sum / s.n, versions: s.versions.size })));
for (let i = 1; i < 6; i++) assert(stats[i].sum > stats[i - 1].sum);
for (const args of [
  [1, -1],
  [6, 1],
  [7, -1],
  [0, 0],
  [3, 2],
  [2, NaN],
])
  assert.throws(() => adjusted(...args));
assert.throws(() => preflight(bank.slice(0, 25), { level: 3, survey: [], recent: [], seed: 0 }));
assert.equal(phase(0, 7, 7, false, 100), 'adjust');
assert.equal(phase(0, 6, 7, false, 2400000), 'expired');
assert.equal(remaining(0, 2399999), 1);
console.log('PASS 1200 paths, seeded replay, linked topics, uniqueness, shortage, boundaries');
