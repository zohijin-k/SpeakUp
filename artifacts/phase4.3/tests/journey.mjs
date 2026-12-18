import { browser, setup } from '../../phase2/tests/browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const tests = JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json'));
const b = await browser();
try {
  const { p, trace } = await setup(b);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const wait = (state) => p.waitForSelector('body[data-state="' + state + '"]');
  const choice = (name, index) => p.getByLabel(name, { exact: true }).selectOption({ index });
  const url = 'http://127.0.0.1:18001/toeic.html';
  // Accelerate only in the browser harness. Still decode every real asset and
  // use real MediaRecorder + IDB. The live suite runs without this injection.
  await p.route('**/api/toeic', async (route) => {
    const response = await route.fetch();
    const bank = await response.json();
    assert.deepEqual(bank, JSON.parse(fs.readFileSync('artifacts/phase4/bank.json')));
    for (const q of bank) {
      q.seconds = 0.52;
      q.prepare = 0.15;
      if (q.preview) q.preview = 0.18;
    }
    await route.fulfill({ json: bank });
  });
  await p.addInitScript(() => {
    window.steps = [];
    const original = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function (data) {
      const decoded = await original.call(this, data);
      if (decoded.duration < 1) throw Error('truncated');
      return this.createBuffer(1, Math.round(this.sampleRate * 0.09), this.sampleRate);
    };
    new MutationObserver((changes) => {
      for (const c of changes)
        if (c.target === document.body) {
          const stage = document.body.dataset.state;
          const text = document.querySelector('#data').innerText;
          window.steps.push({ stage, heading: document.querySelector('#head').innerText, text });
        }
    }).observe(document, { subtree: true, attributeFilter: ['data-state'] });
  });
  const results = [];
  let failure = false;
  await p.route('**/api/english', async (r) => {
    const field = r
      .request()
      .postDataBuffer()
      .toString('latin1')
      .match(/name="question"\r\n\r\n(s\dq\d+)/)[1];
    assert.equal(await p.getAttribute('body', 'data-state'), 'result');
    results.push(field);
    if (failure) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await r.fulfill({ status: 503 });
      return;
    }
    await r.fulfill({ json: tests[field] });
  });
  p.on('pageerror', (e) => console.log('error', e));
  await p.goto(url);
  for (let set = 1; set <= 5; set++) {
    await click('모의고사');
    await choice('모의고사 회차', set - 1);
    await p.evaluate(() => {
      steps.length = 0;
    });
    await click('응시 시작');
    await wait('answer');
    if (set === 1) await p.screenshot({ path: 'artifacts/phase4.3/flow/mock-live.jpg', quality: 85 });
    await wait('result');
    await p.waitForFunction(() => !document.querySelector('#controls').innerText.includes('나중에 분석'));
    assert.equal(await p.locator('select option').count(), 11);
    if (set === 1) await p.screenshot({ path: 'artifacts/phase4.3/flow/mock-review.jpg', quality: 85 });
    await p.waitForSelector('audio[src]');
    const steps = await p.evaluate(() => window.steps);
    const count = (stage) => steps.filter((s) => s.stage === stage).length;
    assert.equal(count('answer'), 11);
    assert.equal(count('prepare'), 11);
    assert.equal(count('intro'), 2);
    assert.equal(count('direction'), 5);
    assert.equal(count('listen'), 8);
    assert.equal(count('preview'), 1);
    assert.equal(count('saving'), 11);
    assert.equal(results.length, set * 11);
    assert(steps.findIndex((s) => s.stage === 'result') > steps.map((s) => s.stage).lastIndexOf('saving'));
    assert.equal(steps.filter((s) => s.stage === 'listen' && s.heading.includes('10번')).length, 2);
    for (const step of steps.filter((s) => ['answer', 'prepare', 'listen'].includes(s.stage))) {
      assert(!step.text.includes('피드백'));
      if (/· (8|9|10)번/.test(step.heading)) assert(!step.text.includes('?'));
    }
    for (let i = 0; i < 11; i++) {
      const id = 's' + set + 'q' + (i + 1);
      assert.equal(results[(set - 1) * 11 + i], id);
      await choice('답변', i);
      await p.waitForSelector('audio[src]');
      assert((await p.locator('#data').innerText()).includes(tests[id].text));
      await click('문제');
      if (i === 2 || i === 3) await p.waitForFunction(() => document.querySelector('img')?.naturalWidth > 0);
      if (i >= 7 && i < 10) assert.equal(await p.locator('table tr').count(), 4);
      await click('피드백');
    }
    console.log(
      'PASS mock',
      set,
      '11 stored, analyzed after stop, all transcripts, pictures, rows and tabs restored',
    );
    await click('기록');
  }
  assert.equal(new Set(trace.files.map((f) => f.sha)).size, 55);
  assert.equal(await p.locator('.entry').count(), 5);
  await p.locator('.entry').last().click();
  await choice('답변', 4);
  await click('다시 연습');
  await p.uncheck('input[type=checkbox]');
  failure = true;
  await click('녹음 시작');
  await wait('answer');
  await p.waitForTimeout(890);
  await click('녹음 종료');
  await p.waitForSelector('button:text("분석 계속")');
  await p.goto(url + '#history');
  await p.reload();
  await click('복습 필요');
  await p.locator('.entry').first().click();
  await p.waitForSelector('audio[src]');
  failure = false;
  tests.s1q5.text = 'My second recording.';
  await click('분석 계속');
  await p.waitForSelector('#data :text("My second recording.")');
  await click('비교');
  await p.waitForFunction(() => document.querySelectorAll('audio[src]').length === 2);
  const text = await p.locator('#data').innerText();
  assert(text.includes('thirty minutes') && text.includes('second recording'));
  assert.equal(new Set(await p.locator('audio').evaluateAll((l) => l.map((a) => a.src))).size, 2);
  await p.screenshot({ path: 'artifacts/phase4.3/screens/compare.jpg' });
  await click('다음 문제');
  assert.equal(await p.locator('select[aria-label=문항] option:checked').innerText(), '1회 · 6번');
  await click('기록·복습');
  await click('성장 분석');
  assert((await p.locator('#data').innerText()).includes('실전 완료 5 / 5회'));
  console.log(
    'PASS untimed retry, 503 recovery after reload, incorrect queue, first/latest audio, next within type, growth',
  );
  assert.deepEqual(await p.evaluate(() => qaSpeech), []);
  assert(trace.requests.every((r) => r.path === '/api/english'));
  assert.deepEqual(trace.errors, []);
  console.log(
    'PASS no coach calls or TTS, 55 independent recording hashes. Scaled times and simulated transcripts.',
  );
} finally {
  await b.close();
}
