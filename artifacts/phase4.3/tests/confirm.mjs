import { setup } from '../../phase2/tests/browser.mjs';
import { launch } from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';
const b = await launch({
  args: ['--use-file-for-fake-audio-capture=' + process.cwd() + '/.venv/phase3.wav'],
});
try {
  const { p, trace } = await setup(b);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const url = (process.env.TOEIC_TEST_URL || 'http://127.0.0.1:18001/') + 'toeic.html';
  await p.goto(url);
  await p.getByLabel('유형').selectOption({ index: 2 });
  const started = p.waitForResponse('**/api/english');
  await click('연습 시작');
  await p.waitForSelector('body[data-state=answer]');
  const response = await started;
  const r = await response.json();
  assert(response.ok() && r.metrics.seconds > 14.6 && r.metrics.seconds < 15.4);
  console.log('PASS timed drill and real Whisper', r.metrics.seconds, r.task.status, r.text);
  await click('전사');
  await click('전사 확인·수정');
  const original = await p.locator('textarea').inputValue();
  assert.equal(original, r.text);
  const confirmed = 'I goes to school by train. It takes ten minutes.';
  await p.locator('textarea').fill(confirmed);
  await p.route('**/api/toeic/review', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await click('확인 후 분석');
  await p.waitForSelector('#message:text("저장하지 못했습니다")');
  assert.equal(await p.locator('textarea').inputValue(), confirmed);
  await p.setViewportSize({ width: 390, height: 844 });
  assert(
    await p.evaluate(
      () =>
        document.documentElement.scrollHeight <= innerHeight &&
        document.querySelector('#controls').getBoundingClientRect().bottom <= innerHeight,
    ),
  );
  await click('확인 후 분석');
  await p.waitForSelector('#data :text("내가 확인한 전사")');
  await p.goto(url + '#history');
  await p.reload();
  await p.locator('.entry').first().click();
  assert((await p.innerText('#data')).includes('I go to school by train.'));
  await p.screenshot({ path: 'artifacts/phase4.3/screens/confirmed.jpg' });
  await click('전사');
  assert((await p.innerText('#data')).includes(original));
  await click('측정');
  assert((await p.innerText('#data')).includes(r.metrics.seconds + '초'));
  assert.equal(trace.files.length, 1);
  const bad = await p.request.post(new URL('/api/toeic/review', url).href, {
    form: { owner: 'wrong', question: 's1q5', text: 'Hello' },
  });
  assert.equal(bad.status(), 403);
  assert.deepEqual(trace.errors, []);
  console.log(
    'PASS manual transcript, 503 input retained, verified correction, reload, original audio STT and measurements preserved. Cross-account blocked.',
  );
} finally {
  await b.close();
}
