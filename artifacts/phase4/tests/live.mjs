import { setup } from '../../phase2/tests/browser.mjs';
import { launch } from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const b = await launch({
  args: ['--use-file-for-fake-audio-capture=' + process.cwd() + '/.venv/phase3.wav'],
});
try {
  const { p, trace } = await setup(b);
  await p.addInitScript(() => {
    window.log = [];
    const push = (state) =>
      log.push({
        state,
        at: Math.round(performance.now()),
        title: document.querySelector('#head strong')?.innerText,
      });
    const proto = MediaRecorder.prototype;
    for (const key of ['start', 'stop']) {
      const orig = proto[key];
      proto[key] = function (...args) {
        push(key);
        return orig.apply(this, args);
      };
    }
    new MutationObserver((changes) => {
      for (const change of changes) if (change.target === document.body) push(document.body.dataset.state);
    }).observe(document, { subtree: true, attributeFilter: ['data-state'] });
  });
  p.on('pageerror', console.error);
  const responses = [];
  p.on('response', async (r) => {
    if (r.url().endsWith('/api/english')) responses.push(await r.json());
  });
  await p.goto('http://127.0.0.1:18001/toeic.html');
  await p.getByText('모의고사', { exact: true }).click();
  await p.getByText('응시 시작').click();
  await p.waitForSelector('body[data-state=prepare]');
  console.log('Started', new Date(), await p.evaluate(() => log));
  await p.screenshot({ path: 'artifacts/phase4/screens/mock-prep.jpg' });
  await p.waitForFunction(
    () =>
      (document.body.dataset.state === 'result' && document.querySelector('audio[src]')) ||
      (document.body.dataset.state === 'result' &&
        document.querySelector('#head').innerText.includes('중단')),
    null,
    { timeout: 1200000 },
  );
  const log = await p.evaluate(() => window.log);
  console.log(log, await p.locator('#head').innerText(), await p.locator('#data').innerText());
  assert.equal(await p.locator('select option').count(), 11);
  assert.equal(responses.length, 11);
  assert.equal(trace.files.length, 11);
  assert.deepEqual(trace.errors, []);
  assert.deepEqual(await p.evaluate(() => audit.calls), [{ audio: true, video: false }]);
  assert.deepEqual(await p.evaluate(() => qaSpeech), []);
  assert(!trace.requests.some((x) => x.path !== '/api/english'));
  const states = (key) => log.filter((x) => x.state === key).map((x) => x.at);
  assert.equal(states('listen').length, 8);
  assert.equal(states('preview').length, 1);
  assert(states('analysis')[0] >= states('stop')[10]);
  const questions = JSON.parse(fs.readFileSync('artifacts/phase4/bank.json')).slice(0, 11);
  for (const [i, q] of questions.entries()) {
    const start = states('start')[i];
    const length = states('stop')[i] - start;
    const prep = start - states('prepare')[i];
    const r = responses[i];
    console.log(q.id, {
      prep,
      length,
      decoded: r.metrics.seconds,
      stt: r.text.slice(0, 80),
      status: r.task.status,
    });
    assert(Math.abs(length - q.seconds * 1000) < 400);
    assert(Math.abs(prep - q.prepare * 1000) < 400);
    assert(Math.abs(r.metrics.seconds - q.seconds) < 0.4);
  }
  assert.equal(new Set(trace.files.map((f) => f.sha)).size, 11);
  console.log('PASS real-time full mock, 11 independent WebMs and local STT, zero live intervention');
} finally {
  await b.close();
}
