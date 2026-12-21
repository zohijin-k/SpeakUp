import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, setup, base, hash } from '../../phase4.3/tests/browser.mjs';

const dir = 'artifacts/phase5.1/';
const b = await browser();
try {
  const { p, trace } = await setup(b);
  await p.goto(base + 'english.html?exam=opic');
  await p.waitForSelector('#interview .tiles');
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const load = () =>
    p.evaluate(async () => {
      const store = await import('/src/opic/store.ts');
      const a = (await store.list())[0].answers[0];
      const buf = await (await store.audio(a.id)).arrayBuffer();
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
      return { a, sha };
    });
  // Use the same stored recording flow as the recovery tests in Phase 5.
  const clips = ['STT-challenge', 'past', 'STT-challenge'];
  for (const [i, caseName] of clips.entries()) {
    const clip = fs.readFileSync('artifacts/phase5/evidence/synthetic/' + caseName + '.webm');
    const id = await p.evaluate(async (encoded) => {
      const { save } = await import('/src/opic/store.ts');
      const q = (await (await fetch('/api/opic')).json()).find((q) => q.question_id === 'op-local-03');
      const created = Date.now();
      const run = {
        id: crypto.randomUUID(),
        created,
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
      await save(
        run,
        {
          answers: [{ id: crypto.randomUUID(), created, elapsed: 4500, skipped: false, plays: 1 }],
          end: '완료',
        },
        new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], { type: 'audio/webm' }),
      );
      return run.id;
    }, clip.toString('base64'));
    await p.goto(base + 'english.html?exam=opic&run=' + id);
    await p.getByRole('button', { name: '저장 답변 분석 · 1' }).waitFor();
    const start = performance.now();
    await click('저장 답변 분석 · 1');
    await p.waitForSelector('#transcript', { state: 'attached' });
    if (!(await p.isVisible('#transcript'))) await p.locator('.editor summary').click();
    const wait = Math.round(performance.now() - start);
    const before = await load();
    assert.equal(before.sha, hash(clip));
    if (i === 0) {
      const quiet = await p.evaluate(async (answer) => {
        const { grade, concerns } = await import('/src/opic/store.ts');
        const { guidance } = await import('/src/review-guidance.ts');
        const result = grade.parse({
          ...answer.result,
          review: { state: 'amplified', regions: [] },
          metrics: { ...answer.result.metrics, volume: null, quiet: [[0, 3.5]] },
        });
        return {
          notice: guidance(result),
          flags: concerns({ ...answer, result }, { question_type: 'describe' }),
        };
      }, before.a);
      assert.match(quiet.notice, /원음을 듣고 확인/);
      assert(quiet.flags.includes('긴 저음량 구간'));
      assert(!quiet.flags.includes('긴 침묵') && !quiet.flags.includes('무응답'));
    }
    const text =
      i === 1
        ? "We didn't went to Busan last year. We drove to Seoul and stopped in Daejeon."
        : 'We went to Jeju last June and stopped in Seogwipo for lunch.';
    if (i === 0) {
      const cue = p.getByRole('button', { name: /^Suit · 인식이 불확실한 .*초 구간 듣기/ });
      await cue.waitFor();
      const region = before.a.result.review.regions.find((r) => r.word === 'Suit');
      assert.equal(Number(await cue.getAttribute('data-from')), region.start);
      assert.equal(Number(await cue.getAttribute('data-to')), region.end);
      await p.screenshot({ path: dir + 'screens/regions.png' });
      await p.route('**/api/opic/review', (r) => r.fulfill({ status: 503 }), { times: 1 });
      await p.fill('#transcript', text);
      await click('전사 확인 후 검토');
      await p.getByText(/전사 검토에 실패/).waitFor();
      assert.equal(await p.inputValue('#transcript'), text);
      assert.deepEqual(await load(), before);
    }
    const count = trace.files.length;
    await p.fill('#transcript', text);
    const recheck = performance.now();
    await click('전사 확인 후 검토');
    await p.locator('.said').getByText('확인한 전사', { exact: true }).waitFor();
    console.log('click to visible ms', i + 1, wait, Math.round(performance.now() - recheck));
    await p.reload();
    await p.waitForSelector('#transcript', { state: 'attached' });
    const after = await load();
    assert.equal(count, trace.files.length);
    assert.deepEqual(after.a.result, before.a.result);
    assert.equal(after.a.confirmed.text, text);
    assert.equal(after.sha, before.sha);
    assert.equal(await p.locator('.said .unsure').count(), 0);
    if (i === 0) {
      await p.getByText(/원래 전사와 음성 측정/).click();
      await click('음성 다시 분석');
      await p.waitForSelector('#transcript', { state: 'attached' });
      const next = await load();
      assert.deepEqual(next.a.original, before.a.result);
      assert.deepEqual(next.a.confirmed, after.a.confirmed);
      assert.equal(next.sha, before.sha);
    }
    if (i === 1) assert.equal(after.a.confirmed.task.grammar[0].replacement, "didn't go");
    if (i === 2) {
      const change = p.getByText(/교정 후보 1회 → 0회/);
      await change.scrollIntoViewIfNeeded();
      await p.screenshot({ path: dir + 'screens/repeated.png' });
    }
    console.log(
      'PASS',
      caseName,
      before.a.result.review.state,
      '->',
      after.a.confirmed.task.status,
      after.sha.slice(0, 12),
    );
  }
  assert.deepEqual(trace.models, []);
  assert.deepEqual(trace.errors, []);
  console.log(
    'PASS timed region, 503 retry, original after re-analysis, confirmation persists, recurring edit count',
  );
} finally {
  await b.close();
}
