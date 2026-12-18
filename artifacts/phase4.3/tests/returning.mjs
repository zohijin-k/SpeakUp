import { browser, setup, base, dir } from './browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const b = await browser();
try {
  const { p, trace } = await setup(b);
  await p.goto(base + 'profile.html');
  await p.waitForSelector('.profile:not([inert])');
  await p.selectOption('#exam', '토익스피킹');
  await p.fill('#exam-date', '2027-01-09');
  await p.fill('#grade', 'IH');
  await p.fill('#goal', '사진 묘사에서 위치와 동작 말하기');
  await p.click('button[type=submit]');
  await p.evaluate(
    async ([result, wav]) => {
      const { save } = await import('/src/toeic/store.ts');
      const clip = new Blob([Uint8Array.from(atob(wav), (x) => x.charCodeAt(0))], { type: 'audio/wav' });
      result.task.coverage = false;
      for (let i = 0; i < 3; i++) {
        const take = { id: crypto.randomUUID(), question: 's1q3', elapsed: 30000, bytes: clip.size, result };
        await save(
          {
            id: crypto.randomUUID(),
            created: Date.now() - i * 86400000,
            mode: 'drill',
            questions: ['s1q3'],
            timed: true,
            complete: true,
            reason: '',
            takes: [take],
          },
          take,
          clip,
        );
      }
    },
    [
      JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json')).s1q3,
      fs.readFileSync('.venv/phase3.wav').toString('base64'),
    ],
  );
  await p.click('.wordmark');
  await p.waitForSelector('[aria-busy=false]');
  await p.click('#queue');
  assert.equal(await p.locator('#recent-practice a').count(), 3);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(200);
    for (const sel of ['#home-action', '#home-date', '#previous', '#queue', '#recent-practice a']) {
      const el = p.locator(sel).first();
      assert(
        await el.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.y >= 0 &&
            r.bottom <= innerHeight &&
            e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          );
        }),
        sel,
      );
    }
    await p.screenshot({ path: dir + 'flow/return-' + width + '.jpg', quality: 86 });
  }
  await p.click('.week a');
  await p.waitForSelector('#graph svg');
  assert.match(await p.innerText('#pattern'), /3회/);
  assert.equal(await p.locator('#metric option:not([disabled])').count(), 3);
  await p.screenshot({ path: dir + 'flow/pattern.jpg', quality: 86 });
  await p.click('[data-view=reports]');
  await p.waitForSelector('#preview details');
  await p.locator('#preview summary').press('Enter');
  await p.click('#preview details a');
  await p.waitForSelector('.review-grid');
  assert.deepEqual(trace.errors, []);
  console.log('PASS goal, date, review queue, repeated observations, available metrics and previous take');
} finally {
  await b.close();
}
