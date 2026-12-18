import { browser, setup } from '../../phase2/tests/browser.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const b = await browser();
try {
  const { p, trace } = await setup(b);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const url = 'http://127.0.0.1:18001/toeic.html';
  const screen = (name) => p.screenshot({ path: 'artifacts/phase4.3/screens/' + name + '.jpg' });
  const sample = JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json')).s1q5;
  let resume;
  const stalled = new Promise((resolve) => {
    resume = resolve;
  });
  await p.route('**/api/english', async (r) => {
    await stalled;
    await r.fulfill({ json: sample });
  });
  await p.goto(url);
  await p.getByLabel('유형').selectOption({ index: 2 });
  await p.uncheck('input');
  await click('녹음 시작');
  await p.waitForSelector('[data-state=answer]');
  await p.waitForTimeout(1250);
  const t = Date.now();
  await click('녹음 종료');
  await p.waitForSelector('audio[src]');
  console.log('stop to replay controls ms', Date.now() - t);
  await p.waitForSelector('#message:text("분석 중")');
  await screen('pending');
  await click('다음 문제');
  assert.match(await p.getByLabel('문항').locator('option:checked').innerText(), /6번/);
  const completed = p.waitForResponse('**/api/english');
  resume();
  await completed;
  await p.waitForTimeout(300);
  assert.match(await p.getByLabel('문항').locator('option:checked').innerText(), /6번/);
  await click('기록·복습');
  await p.locator('.entry').first().click();
  await p.waitForSelector('.review-grid');
  await screen('automatic');
  await click('전사');
  await click('전사 확인·수정');
  await p.locator('textarea').fill('I goes to work by bus. It takes twenty minutes. I do not drive.');
  await click('확인 후 분석');
  await p.waitForSelector('.review-grid');
  for (const label of ['내가 확인한 전사', '핵심 오류', '교정 문장', '추천 답변', "I don't drive."])
    assert((await p.innerText('#data')).includes(label));
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollHeight <= innerHeight &&
          [...document.querySelectorAll('.review-grid h2,audio,#controls button')].every(
            (e) => e.getBoundingClientRect().bottom <= innerHeight && e.getBoundingClientRect().top >= 0,
          ),
      ),
    );
    await screen('review-' + width);
  }
  await click('다시 연습');
  await p.waitForSelector('[data-state=answer]');
  await p.waitForTimeout(1100);
  await click('녹음 종료');
  await p.waitForSelector('.review-grid');
  assert.deepEqual(trace.errors, []);
  console.log('PASS delayed response, next question preserved, manual text, inline feedback, direct retry');
} finally {
  await b.close();
}
