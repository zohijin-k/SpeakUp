import { browser, setup } from '../../phase2/tests/browser.mjs';
import assert from 'node:assert/strict';
const url = 'http://127.0.0.1:18001/toeic.html';
const b = await browser();
try {
  for (const fault of ['denyMic', 'encoder', 'network', 'hidden', 'track', 'lag', 'reload', 'abort']) {
    const { p, trace } = await setup(b, fault);
    p.setDefaultTimeout(15000);
    const wait = (s) => p.waitForSelector('body[data-state=' + s + ']');
    const click = (name) => p.getByRole('button', { name, exact: true }).click();
    await p.route('**/api/toeic', async (route) => {
      const bank = await (await route.fetch()).json();
      for (const q of bank) {
        q.prepare = 0.24;
        q.seconds = q.number === 1 && fault === 'reload' ? 0.55 : 6;
      }
      await route.fulfill({ json: bank });
    });
    if (fault === 'network') await p.route('**/toeic/s1q11.mp3', (r) => r.abort());
    await p.goto(url);
    await click('모의고사');
    await click('응시 시작');
    if (fault === 'abort') {
      await wait('direction');
      await click('응시 중단');
    }
    if (fault === 'hidden') {
      await wait('direction');
      await p.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    if (fault === 'track') {
      await wait('answer');
      await p.evaluate(() => [...testTracks][0].dispatchEvent(new Event('ended')));
    }
    if (fault === 'lag') {
      await p.evaluate(() => {
        const observer = new MutationObserver(() => {
          if (document.body.dataset.state !== 'prepare') return;
          observer.disconnect();
          const end = performance.now() + 1000;
          while (performance.now() < end) {}
        });
        observer.observe(document.body, { attributeFilter: ['data-state'] });
      });
    }
    if (fault === 'reload') {
      await p.waitForFunction(
        () =>
          document.body.dataset.state === 'answer' &&
          document.querySelector('#head').innerText.includes('2번'),
      );
      p.once('dialog', (d) => d.accept());
      await p.reload();
      await click('기록·복습');
      const entry = p.locator('.entry').first();
      assert.match(await entry.innerText(), /중단 1\/11/);
      await entry.click();
      await p.waitForSelector('audio[src]');
    }
    await wait('result');
    assert.match(await p.locator('#head').innerText(), /중단/);
    if (fault !== 'reload') assert.equal(await p.locator('#surface audio').count(), 0);
    if (fault === 'network') assert.deepEqual(await p.evaluate(() => audit.calls), []);
    assert.equal(trace.requests.length, 0);
    assert.deepEqual(trace.errors, []);
    assert.deepEqual(await p.evaluate(() => qaSpeech), []);
    assert((await p.evaluate(() => snapshot().tracks)).every((t) => t[1] === 'ended'));
    console.log('PASS', fault, (await p.locator('#data').innerText()).slice(0, 80));
    await p.close();
  }
} finally {
  await b.close();
}
