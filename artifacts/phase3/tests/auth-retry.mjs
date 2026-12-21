import { browser, base } from '../../phase2/tests/browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const b = await browser();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.setDefaultTimeout(10000);
try {
  await p.route('https://**/*', (r) => r.abort());
  await p.goto(base + 'index.html');
  await p.click('[href*="exam=opic"]');
  await p.waitForSelector('#signup-btn:enabled');
  await p.fill('#email', crypto.randomUUID() + '@example.test');
  await p.fill('#password', crypto.randomUUID());
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await p.route('**/api/english', async (r) => {
    await gate;
    return r.continue();
  });
  await p.click('#signup-btn');
  await p.click('#signup-submit');
  await p.waitForURL('**/english.html?exam=opic');
  assert.equal(await p.isVisible('#timed'), false);
  release();
  await p.click('#timed');
  assert.equal(await p.innerText('#actions button'), '실전 시작');
  assert.match(await p.innerText('#exam'), /오픽/);
  console.log('PASS home → login → OPIc, no interactive policy until catalog is ready');
  const answer = JSON.parse(fs.readFileSync('.venv/phase3-result.json'));
  await p.evaluate(async (answer) => {
    const { save } = await import('/src/drills.ts');
    answer.feedback.ai = null;
    answer.feedback.status = 'failed';
    answer.feedback.retry = { token: 'invalid', text: answer.text };
    await save({
      id: 'retry',
      question: 'office',
      exam: 'toeic',
      audio: new Blob(),
      result: answer,
      title: 'test',
      created: Date.now(),
    });
  }, answer);
  await p.goto(base + 'english.html?exam=toeic&id=retry');
  await p.click('#notice button');
  await p.waitForSelector('#notice:text("근거 만료")');
  await p.click('[data-tab=text]');
  assert((await p.innerText('#data')).includes(answer.text));
  assert((await p.innerText('#notice')).includes('녹음 재분석'));
  await p.route('**/api/english/retry', (r) => r.fulfill({ json: answer.feedback }));
  await p.reload();
  await p.click('#notice button');
  await p.waitForSelector('#notice:text("이 브라우저에 저장됨")');
  await p.reload();
  await p.waitForSelector('[data-tab=signals]');
  assert.equal(await p.isVisible('#notice button'), false);
  console.log('PASS expired signature keeps transcript; successful injected model retry survives reload');
} finally {
  await b.close();
}
