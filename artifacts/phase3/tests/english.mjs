import { setup, base } from '../../phase2/tests/browser.mjs';
import { launch } from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const b = await launch({
  args: ['--use-file-for-fake-audio-capture=' + process.cwd() + '/.venv/phase3.wav'],
});
try {
  const { p, trace } = await setup(b);
  const wait = (state) => p.waitForSelector('body[data-state=' + state + ']', { timeout: 120000 });
  const primary = () => p.click('#actions .btn-primary');
  if (!process.argv.includes('opic')) {
    await p.goto(base + 'english.html?exam=toeic');
    await wait('ready');
    await primary();
    await wait('recording');
    await p.waitForTimeout(6750);
    await primary();
    await wait('pending');
    assert.deepEqual(await p.evaluate(() => audit.calls), [{ audio: true, video: false }]);
    const id = p.url();
    await p.route('**/api/english', (r) => r.fulfill({ status: 502 }), { times: 1 });
    await primary();
    await p.waitForSelector('#notice:text("분석 실패")');
    await p.reload();
    await wait('pending');
    assert.equal(p.url(), id);
    console.log('PASS voice only, on-demand coaching, failure and reload');
    const result = p.waitForResponse(
      (r) => r.url().endsWith('/api/english') && r.request().method() === 'POST',
      { timeout: 120000 },
    );
    await primary();
    const response = await result;
    console.log('response', response.status());
    const answer = await response.json();
    console.log(JSON.stringify(answer));
    assert(response.ok());
    await wait('results');
    assert.match(answer.text, /home/i);
    assert(answer.words.length > 10 && answer.wpm > 0);
    fs.writeFileSync('.venv/phase3-result.json', JSON.stringify(answer));
    for (const tab of ['text', 'signals', 'coach']) {
      await p.click('[data-tab=' + tab + ']');
      await p.screenshot({ path: 'artifacts/phase3/after/english-' + tab + '.jpg' });
    }
    await p.goto(base + 'dashboard.html#english');
    await p.click('#attempts a');
    await wait('results');
    await primary();
    await wait('ready');
    assert.equal(await p.locator('#items [aria-pressed=true]').innerText(), '재택근무');
    console.log('PASS grounded result, tabs, history and retry');
    await p.click('#timed');
    await primary();
    await wait('preparing');
    assert.equal(await p.locator('details').count(), 0);
    await wait('recording');
    assert.equal(await p.locator('#tabs').isVisible(), false);
    assert.deepEqual(await p.evaluate(() => window.qaSpeech), []);
    assert(!trace.requests.some((r) => r.path.includes('coach') || r.path.includes('transcribe')));
    assert.equal(trace.files.length, 2);
    console.log('PASS 45s prepare, recording without coaching, TTS or intermediate upload');
    await wait('results');
    assert.equal(trace.files.length, 3);
    console.log('PASS 60s automatic stop and evaluation');
  }
  await p.goto(base + 'english.html?exam=opic');
  await wait('ready');
  await p.click('#timed');
  assert.equal(await p.innerText('#actions .btn-primary'), '실전 시작');
  await primary();
  await wait('recording');
  await p.waitForTimeout(5000);
  await primary();
  await wait('results');
  assert.deepEqual(trace.errors, []);
  console.log('PASS OPIc manual stop, independent evaluation');
} finally {
  await b.close();
}
