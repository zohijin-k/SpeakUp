import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, setup, base, hash } from '../../phase4.3/tests/browser.mjs';

const d = 'artifacts/phase5.1/';
const b = await browser();
try {
  const { p, trace } = await setup(b);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const rows = fs
    .readFileSync(d + 'evidence/final-after.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
  for (const id of ['t09', 't20']) {
    const r = rows.find((x) => x.id === id);
    const blob = fs.readFileSync(d + 'evidence/final/' + id + '.webm');
    assert.equal(hash(blob), r.sha);
    await p.goto(base + 'toeic.html');
    await p.waitForSelector('#head button');
    const runId = await p.evaluate(
      async ({ r, encoded }) => {
        const { save, graded } = await import('/src/toeic/store.ts');
        const clip = new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], {
          type: 'audio/webm',
        });
        const take = {
          id: crypto.randomUUID(),
          question: r.q,
          elapsed: r.auto.metrics.seconds * 1000,
          bytes: clip.size,
          result: graded.parse(r.auto),
        };
        const run = {
          id: crypto.randomUUID(),
          created: Date.now(),
          mode: 'drill',
          timed: false,
          complete: true,
          questions: [r.q],
          takes: [take],
          reason: '',
        };
        await save(run, take, clip);
        return run.id;
      },
      { r, encoded: blob.toString('base64') },
    );
    await p.goto(base + 'toeic.html#run=' + runId + '&take=0');
    await p.reload();
    await p.getByText('핵심 오류와 확인할 점', { exact: true }).waitFor();
    if (id === 't20') assert.match(await p.innerText('#data'), /초 “job/);
    await click('전사');
    await click('전사 확인·수정');
    await p.fill('textarea', r.text);
    await click('확인 후 분석');
    await p.getByText('내가 확인한 전사 · 텍스트 분석', { exact: true }).waitFor();
    assert.equal(await p.getByText(/녹음과 대조할 구간/).count(), 0);
    await p.reload();
    await p.getByText('내가 확인한 전사 · 텍스트 분석', { exact: true }).waitFor();
    await click('전사');
    assert((await p.innerText('#data')).includes(r.auto.text));
    console.log('PASS', id, 'real confirmed text persisted, automatic transcript remains');
  }
  await click('비교');
  await p.getByText(/“He work” 교정 후보 1회 → 0회/).waitFor();
  assert.match(await p.innerText('#data'), /I didn't ran yesterday/);
  await p.screenshot({ path: d + 'screens/toeic-repeat.png' });
  assert.equal(trace.files.length, 0);
  assert.deepEqual(trace.errors, []);
  console.log('PASS first to latest comparison, same prompt, different error, no audio re-upload');
} finally {
  await b.close();
}
