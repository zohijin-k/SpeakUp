import { setup, browser, base, dir, select } from './browser.mjs';
import assert from 'node:assert/strict';
const b = await browser();
const sizes = [
  [1440, 900],
  [1280, 800],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [320, 568],
];
const capture = (p, name) => p.screenshot({ path: dir + 'flow/' + name + '.jpg', quality: 86 });
let issues = 0;
async function matrix(p, name, selectors) {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(150);
    const bad = await p.evaluate((selectors) => {
      const bad = [];
      if (
        document.documentElement.scrollHeight > innerHeight ||
        document.documentElement.scrollWidth > innerWidth ||
        scrollX ||
        scrollY
      )
        bad.push('page');
      for (const s of selectors.split(',')) {
        const e = document.querySelector(s),
          r = e?.getBoundingClientRect();
        if (
          !r ||
          r.width === 0 ||
          r.x < 0 ||
          r.y < 0 ||
          r.right > innerWidth + 1 ||
          r.bottom > innerHeight + 1 ||
          !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        )
          bad.push([s, r?.toJSON()]);
      }
      for (const e of document.querySelectorAll('main *')) {
        if (!e.clientHeight || !e.clientWidth || e.matches('svg *,input,select,textarea,audio,video,canvas'))
          continue;
        if (
          e.scrollWidth > e.clientWidth + 2 ||
          (e.scrollHeight > e.clientHeight + 2 && ['clip', 'hidden'].includes(getComputedStyle(e).overflowY))
        )
          bad.push([
            'clip',
            e.id || e.className || e.tagName,
            e.scrollWidth - e.clientWidth,
            e.scrollHeight - e.clientHeight,
          ]);
      }
      return bad;
    }, selectors);
    if (bad.length) {
      console.log(name, width, bad);
      issues++;
    }
    if ([320, 390, 1440].includes(width)) await capture(p, name + '-' + width);
  }
  console.log('tested', name);
}
try {
  const touch = await b.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  touch.setDefaultTimeout(7000);
  await touch.route('https://**/*', (r) => r.abort());
  await touch.addInitScript(() => {
    window.calls = [];
    navigator.mediaDevices.getUserMedia = async () => {
      calls.push('device');
      throw Error();
    };
    HTMLMediaElement.prototype.play = async () => calls.push('audio');
  });
  await touch.goto(base);
  await touch.waitForSelector('.welcome');
  await touch.tap('.menu-toggle');
  await touch.keyboard.press('Escape');
  assert.equal(await touch.getAttribute('.menu-toggle', 'aria-expanded'), 'false');
  await touch.tap('#next');
  await touch.tap('[data-input=avatar]');
  await capture(touch, 'guide-mode');
  await touch.press('#next', 'Enter');
  await capture(touch, 'guide-analysis');
  assert.deepEqual(await touch.evaluate(() => [...calls, ...qaSpeech]), []);
  await touch.tap('#next');
  await touch.waitForSelector('#login-btn:enabled');
  await touch.fill('#email', crypto.randomUUID() + '@example.test');
  await touch.fill('#password', crypto.randomUUID());
  await touch.tap('#signup-btn');
  await touch.fill('#display-name', 'QA');
  await touch.tap('#signup-submit');
  await touch.waitForSelector('#project-name');
  await touch.tap('#scenarios button:first-child');
  await touch.press('#project-name', 'Enter');
  await touch.waitForSelector('#focus-chip-group');
  await matrix(touch, 'focus', '#start-session,#prev-step,.focus-grid label:last-child');
  await touch.tap('.focus-grid label:first-child');
  await touch.tap('#start-session');
  await touch.waitForSelector('#mode-picker button:enabled');
  assert.equal(await touch.getAttribute('#mode-picker button', 'data-mode'), 'avatar');
  assert.deepEqual(await touch.evaluate(() => calls), []);
  await touch.tap('.wordmark');
  await touch.waitForSelector('[aria-busy=false]');
  await matrix(touch, 'empty-home', '#home-action,.week a,#queue');
  await touch.tap('.menu-toggle');
  await touch.tap('nav a:last-child');
  await touch.waitForSelector('#open');
  await matrix(touch, 'empty-records', '#retry,#open');
  await touch.tap('[data-view=growth]');
  await touch.waitForSelector('#repeat');
  await matrix(touch, 'empty-growth', '#repeat,#metric');
  await touch.tap('.account');
  await touch.waitForSelector('.profile:not([inert])');
  await touch.tap('#study-tabs button:last-child');
  await capture(touch, 'profile-mode');
  await touch.tap('[data-panel=media]');
  await touch.tap('#policy-info');
  await touch.keyboard.press('Escape');
  assert.equal(await touch.isVisible('dialog'), false);
  console.log(
    'PASS touch, keyboard, menu escape, guide mode after signup, no devices, reduced motion, privacy dialog',
  );
  await touch.close();
  const { p, trace } = await setup(b);
  await p.goto(base + 'english.html?exam=opic');
  await p.waitForSelector('#listen');
  for (const [i, key] of ['park', 'trip'].entries()) {
    await p.locator('#items button').nth(i).click();
    await p.click('#reveal');
    assert(!(await p.innerText('#prompt').then((x) => x.includes('?'))));
    const res = p.waitForResponse('**/opic/' + key + '.mp3');
    await p.click('#listen');
    assert((await res).ok());
    await p.waitForSelector('#listen:text("듣기 중지")');
    await p.click('#listen');
    await p.click('#reveal');
  }
  assert.deepEqual(await p.evaluate(() => audit.calls), []);
  await p.click('summary');
  await matrix(p, 'opic-hint', '#listen,#actions button,summary');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=recording]');
  await matrix(p, 'opic-record', '#actions button');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=pending]');
  await matrix(p, 'opic-pending', '#actions .btn-primary,audio');
  await p.route('**/api/english', (r) => r.fulfill({ status: 503 }), { times: 1 });
  await p.click('#actions .btn-primary');
  await p.waitForSelector('#notice:text("Whisper")');
  await capture(p, 'opic-recovery');
  await p.reload();
  await p.waitForSelector('audio');
  await p.click('#actions .btn-primary');
  await p.waitForSelector('[data-state=results]', { timeout: 180000 });
  await matrix(p, 'opic-results', '#actions .btn-primary,#tabs button,audio');
  await p.click('#actions .btn-primary');
  await p.waitForSelector('[data-state=ready]');
  await p.click('#timed');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=recording]');
  await p.waitForTimeout(5000);
  await p.click('#actions button');
  await p.waitForSelector('[data-state=results]', { timeout: 180000 });
  await p.goto(base + 'dashboard.html');
  await p.waitForSelector('#preview details');
  await p.click('#preview summary');
  await capture(p, 'compare');
  assert.deepEqual(trace.errors, []);
  console.log('PASS question audio, OPIc manual, 503/reload, single-question mode, compare');
  await p.close();
  for (const mode of ['avatar', 'camera', 'voice']) {
    const { p, trace } = await setup(b);
    await select(p, mode);
    await p.click('#btn-start:enabled');
    await p.waitForSelector('#btn-stop:enabled');
    await matrix(p, mode, '#btn-stop,#btn-pause,#right-sidebar-toggle,#left-sidebar-toggle,.timer');
    await p.click('#btn-pause');
    await p.click('#btn-pause');
    assert.deepEqual(trace.errors, []);
    await p.close();
  }
  console.log({ issues });
  assert.equal(issues, 0);
} finally {
  await b.close();
}
