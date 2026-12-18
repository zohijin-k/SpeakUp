import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, setup, base, hash } from '../../phase4.3/tests/browser.mjs';

const dir = 'artifacts/phase5/';
const data = fs
  .readFileSync(dir + 'evidence/pairs.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
assert.equal(data.length, 50);
const rows = data.filter((x) => ['withheld', 'partial'].includes(x.audio.task.status));
const b = await browser();
try {
  const { p, trace } = await setup(b);
  await p.setViewportSize({ width: 1440, height: 1650 });
  await p.goto(base + 'english.html?exam=opic');
  await p.waitForSelector('#interview .tiles');
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const inspect = async (id) =>
    p.evaluate(async (id) => {
      const { audio, list } = await import('/src/opic/store.ts');
      const a = (await list()).find((r) => r.id === id).answers[0];
      const bytes = await (await audio(a.id)).arrayBuffer();
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
      return { a, digest };
    }, id);
  let retry = false,
    regained = 0;
  const outcomes = {};
  for (const x of rows) {
    const clip = fs.readFileSync(dir + 'evidence/synthetic/' + x.case.replaceAll(' ', '-') + '.webm');
    assert.equal(hash(clip), x.sha256);
    // Stage the original recorded fixture only. All analysis and confirmation go through the real UI.
    const id = await p.evaluate(
      async ({ qid, encoded, seconds }) => {
        const { save } = await import('/src/opic/store.ts');
        const q = (await (await fetch('/api/opic')).json()).find((q) => q.question_id === qid);
        const now = Date.now();
        const run = {
          id: crypto.randomUUID(),
          created: now,
          level: q.difficulty,
          seed: 0,
          survey: [],
          recent: [],
          rev: 0,
          mock: false,
          questions: [{ ...q, reason: '직접 선택' }],
          answers: [],
          plays: 0,
        };
        const a = {
          id: crypto.randomUUID(),
          created: now,
          elapsed: seconds * 1000,
          skipped: false,
          plays: 1,
        };
        await save(
          run,
          { answers: [a], end: '완료' },
          new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], { type: 'audio/webm' }),
        );
        return run.id;
      },
      { qid: x.qid, encoded: clip.toString('base64'), seconds: x.audio.metrics.seconds },
    );
    await p.goto(base + 'english.html?exam=opic&run=' + id);
    await click('저장 답변 분석 · 1');
    await p.waitForSelector('#transcript', { timeout: 100000 });
    const before = await inspect(id);
    assert.equal(before.digest, x.sha256);
    assert.equal(before.a.result.text, x.audio.text);
    assert.equal(before.a.result.task.status, x.audio.task.status);
    assert.equal(await p.inputValue('#transcript'), before.a.result.text);
    if (x.audio.task.status === 'withheld') assert.match(await p.innerText('main'), /판단 보류/);
    const count = trace.files.length;
    if (!retry && x.reference !== before.a.result.text && x.audio.task.status === 'withheld') {
      await p.screenshot({ path: dir + 'screens/recheck-withheld.png' });
      await p.fill('#transcript', x.reference);
      await p.route('**/api/opic/review', (r) => r.fulfill({ status: 503 }), { times: 1 });
      await click('전사 확인 후 검토');
      await p.getByText(/전사 검토에 실패/).waitFor();
      assert.equal(await p.inputValue('#transcript'), x.reference);
      assert.deepEqual(await inspect(id), before);
      await p.screenshot({ path: dir + 'screens/recheck-503.png' });
      retry = true;
      console.log('PASS 503 retained text, recording and original analysis', x.n);
    }
    await p.fill('#transcript', x.reference);
    await click('전사 확인 후 검토');
    await p.getByText(/확인한 전사/).waitFor({ timeout: 100000 });
    await p.reload();
    await p.getByText(/확인한 전사/).waitFor();
    const after = await inspect(id);
    assert.equal(after.digest, before.digest);
    assert.deepEqual(after.a.result, before.a.result);
    assert.equal(after.a.confirmed.text, x.reference);
    assert.equal(await p.inputValue('#transcript'), x.reference);
    assert.equal(count, trace.files.length);
    const t = after.a.confirmed.task;
    assert.equal(t.status, x.confirmed.status);
    const labels = (task) => x.tasks.map((k, i) => (task.evidence[k] ? i + 1 : '')).join('');
    assert.equal(labels(before.a.result.task), x.abc[0]);
    assert.equal(labels(t), x.abc[2]);
    for (const quote of Object.values(t.evidence)) assert(x.reference.includes(quote));
    const key = x.audio.task.status + ' -> ' + t.status;
    outcomes[key] = (outcomes[key] || 0) + 1;
    if (x.n === 3) await p.screenshot({ path: dir + 'screens/recheck-confirmed.png' });
    if (x.abc[0] !== x.expected && labels(t) === x.expected) regained++;
    console.log('PASS', x.n, x.qid, key, 'original intact', x.sha256.slice(0, 12));
  }
  assert(retry);
  assert.equal(rows.length, 36);
  assert.equal(regained, 18);
  assert.equal(trace.requests.filter((r) => r.path === '/api/opic/review').length, rows.length + 1);
  assert.equal(trace.files.length, rows.length);
  assert.deepEqual(trace.errors, []);
  assert.deepEqual(trace.models, []);
  assert.deepEqual(await p.evaluate(() => snapshot().calls), []);
  console.log(
    JSON.stringify({
      cases: rows.length,
      outcomes,
      regained,
      audioUploads: trace.files.length,
      textReviews: trace.requests.filter((r) => r.path === '/api/opic/review').length,
    }),
  );
} finally {
  await b.close();
}
