import { browser, setup } from '../../phase2/tests/browser.mjs';
import assert from 'node:assert/strict';
const b = await browser();
try {
  const { p, trace } = await setup(b);
  const url = 'http://127.0.0.1:18001/';
  for (const [width, height] of [
    [390, 844],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height });
    await p.goto(url);
    await p.click('a[href*="exam=toeic"]');
    await p.click('#timed');
    assert.equal(await p.innerText('#actions button'), '실전 시작');
    await p.click('a[href*="dashboard"]');
    await p.waitForSelector('#attempts:visible');
    await p.click('[data-view=growth]');
    await p.waitForSelector('#growth:visible');
    await p.click('[data-view=reports]');
    await p.waitForSelector('#reports:visible');
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollHeight <= innerHeight &&
          document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log('PASS built home, TOEIC, reviews, growth and projects', width, height);
  }
  assert.deepEqual(trace.errors, []);
} finally {
  await b.close();
}
