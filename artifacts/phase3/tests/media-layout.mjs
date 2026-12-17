import { browser, setup, base, select } from '../../phase2/tests/browser.mjs';
import assert from 'node:assert/strict';
const b = await browser();
const sizes = [
  [390, 844],
  [768, 1024],
  [1280, 720],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];
async function sweep(p, mode, checks) {
  for (const theme of ['light', 'dark']) {
    await p.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme);
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(300);
      const failures = await p.evaluate((selectors) => {
        const d = document.documentElement;
        const errors = d.scrollHeight > innerHeight || d.scrollWidth > innerWidth ? ['page'] : [];
        for (const s of selectors) {
          const e = document.querySelector(s);
          const r = e.getBoundingClientRect();
          if (
            !r.width ||
            r.x < 0 ||
            r.y < 0 ||
            r.right > innerWidth + 0.5 ||
            r.bottom > innerHeight + 0.5 ||
            !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ||
            e.scrollWidth > e.clientWidth + 2
          )
            errors.push([s, r.toJSON()]);
        }
        return errors;
      }, checks);
      console.log(mode, theme, width, height, failures.length ? failures : 'PASS');
      if ([390, 1280].includes(width))
        await p.screenshot({ path: 'artifacts/phase3/after/' + mode + '-' + width + '-' + theme + '.jpg' });
      assert.deepEqual(failures, []);
    }
  }
}
try {
  const auth = await b.newPage();
  await auth.route('https://**/*', (r) => r.abort());
  await auth.goto(base + 'create-project.html');
  await auth.waitForSelector('#login-btn:enabled');
  await auth.fill('#email', 'qatest@example.test');
  await auth.click('#login-btn');
  await sweep(auth, 'login', ['#email', '#password', '#login-btn', '#signup-btn']);
  await auth.close();
  for (const mode of ['avatar', 'camera', 'error']) {
    const { p, trace } = await setup(b, mode === 'error' ? 'denyCamera' : '');
    await select(p, mode === 'error' ? 'avatar' : mode);
    if (mode === 'error') {
      await p.waitForSelector('#retry');
      await p.evaluate(
        () => (document.querySelector('#status').textContent = '장치 오류입니다. '.repeat(400)),
      );
      await sweep(p, mode, ['#retry', '#use-voice', '#status']);
    } else {
      await p.click('#btn-start:enabled');
      await p.waitForSelector('#btn-stop:enabled');
      await sweep(p, mode, ['#btn-stop', '#btn-pause', '.timer', mode === 'camera' ? '#cam' : '#avatar']);
      const audit = await p.evaluate(() => snapshot());
      if (mode === 'avatar') assert.equal(audit.exposures, 0);
      assert(audit.recorders.includes(mode + '+mic'));
      assert.notEqual(await p.innerText('.timer'), '00:00');
    }
    assert.deepEqual(trace.errors, []);
    await p.close();
  }
} finally {
  await b.close();
}
