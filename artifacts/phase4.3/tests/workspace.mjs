import { browser, base, setup } from './browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const b = await browser();
const p = await b.newPage({ viewport: { width: 360, height: 800 }, colorScheme: 'dark' });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.setDefaultTimeout(10000);
await p.route('https://**/*', (r) => r.abort());
await p.addInitScript(() => {
  localStorage.setItem('speakup-theme', 'dark');
  window.calls = [];
  navigator.mediaDevices.getUserMedia = async () => {
    calls.push('microphone');
    throw new Error('unexpected media');
  };
  HTMLMediaElement.prototype.play = async () => {
    calls.push('play');
  };
});
const email = crypto.randomUUID() + '@example.test',
  password = crypto.randomUUID();
const click = (selector) => p.click(selector);
const wait = (selector) => p.waitForSelector(selector);
async function auth(signup, mail = email) {
  await wait('#login-btn:enabled');
  await p.fill('#email', mail);
  await p.fill('#password', password);
  if (signup) await click('#signup-btn');
  await click(signup ? '#signup-submit' : '#login-btn');
}
async function logout() {
  await click('.account');
  await click('[data-panel=account]');
  const check = async (accept) => {
    let prompted = false;
    p.once('dialog', async (d) => {
      prompted = d.type() === 'confirm';
      await (accept ? d.accept() : d.dismiss());
    });
    await click('#logout-btn');
    assert(prompted);
  };
  await check(false);
  assert(await p.isVisible('#logout-btn'));
  await check(true);
  await wait('#login-btn:enabled');
  assert.equal((await p.request.get(base + 'api/auth/me')).status(), 401);
}
try {
  await p.goto(base);
  await wait('.welcome');
  assert.equal(await p.locator('.site-nav nav a').count(), 4);
  assert.equal(await p.locator('[data-theme-toggle]').count(), 0);
  assert.match(await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme), /light/);
  await click('.help');
  await click('#skip');
  await click('.home header .link');
  await click('[data-purpose=opic]');
  await click('#next');
  assert.match(await p.innerText('#tour-copy'), /경험/);
  await click('#back');
  await click('[data-purpose=toeic]');
  await click('#next');
  await click('#next');
  assert.deepEqual(await p.evaluate(() => [...calls, ...qaSpeech]), []);
  await click('#next');
  await wait('#login-btn:enabled');
  assert.match(p.url(), /return=toeic/);
  console.log('PASS first home, light-only, guide skip/replay/purpose/destination, no media');
  await auth(true);
  await wait('.prompt');
  await click('.wordmark');
  await wait('[aria-busy=false]');
  assert.equal(await p.innerText('#home-date'), '');
  assert.equal(await p.locator('#days b:not(:empty)').count(), 0);
  await click('.account');
  await wait('#goal:enabled');
  await wait('.profile:not([inert])');
  await p.selectOption('#exam', '토익스피킹');
  await p.fill('#grade', 'IH');
  await p.fill(
    '#exam-date',
    await p.evaluate(() => {
      let d = new Date();
      d.setDate(d.getDate() + 14);
      return [d.getFullYear(), ('0' + (d.getMonth() + 1)).slice(-2), ('0' + d.getDate()).slice(-2)].join('-');
    }),
  );
  await click('#study-tabs button:last-child');
  await p.selectOption('#mode', 'avatar');
  await p.check('#voice');
  await click('#study-tabs button:first-child');
  await p.fill('#goal', '테스트 목표');
  await click('button[type=submit]');
  await p.reload();
  await wait('.profile:not([inert])');
  assert.equal(await p.inputValue('#goal'), '테스트 목표');
  assert(await p.isChecked('#voice'));
  const data = JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json'));
  await p.evaluate(
    async (results) => {
      const { save } = await import('/src/toeic/store.ts');
      for (const [i, r] of results.entries()) {
        const take = {
          id: crypto.randomUUID(),
          question: 's1q' + (i === 0 ? 2 : 3),
          result: r,
          elapsed: 5000,
        };
        if (i === 2) take.result.wpm = null;
        if (i === 3) take.result.metrics.quiet = [[0, 1]];
        await save(
          {
            id: crypto.randomUUID(),
            created: Date.now() - 5000 + i,
            mode: 'drill',
            questions: [take.question],
            timed: i !== 1,
            complete: true,
            takes: [take],
          },
          take,
          new Blob(['QA'], { type: 'audio/wav' }),
        );
      }
    },
    [data.s1q2, data.s1q3, data.s1q3, data.s2q3, data.s3q3],
  );
  await click('.wordmark');
  await wait('[aria-busy=false]');
  assert.equal(await p.innerText('#home-date'), 'D-14');
  assert.match(await p.innerText('#home-goal'), /IH/);
  assert.equal(await p.locator('#days b:not(:empty)').count(), 1);
  assert.deepEqual(await p.evaluate(() => [...calls, ...qaSpeech]), []);
  await click('#home-action');
  await wait('.photo');
  assert.match(await p.innerText('.options strong'), /3 \/ 11/);
  await click('.wordmark');
  await click('.week a');
  await wait('#graph svg');
  assert.equal(await p.locator('#group option').count(), 3);
  assert.equal(await p.innerText('#first'), '—');
  assert.equal(await p.locator('circle[cy][fill]').count(), 2);
  for (const m of ['filler', 'silence', 'speed']) {
    await p.selectOption('#metric', m);
    await wait('#graph svg');
  }
  await click('[data-view=reports]');
  await wait('#preview audio');
  assert.equal(await p.locator('#record-picker option').count(), 5);
  await p.selectOption('#record-picker', { index: 4 });
  await wait('#preview audio');
  assert.match(await p.innerText('#preview h2'), /Q2/);
  await click('#open');
  await wait('.review-grid');
  await p.reload();
  await wait('.review-grid');
  await click('.account');
  await click('[data-panel=media]');
  await p.check('#hide-preview');
  await click('.site-nav nav a:last-child');
  await wait('#preview h2');
  assert.equal(await p.locator('#preview audio,#preview video').count(), 0);
  assert.match(await p.innerText('#preview'), /미리보기가 꺼져/);
  await click('#open');
  await wait('.review-grid');
  console.log('PASS mobile record picker, hidden preview and direct review');
  console.log(
    'PASS settings reload, D-14, week dedup, direct Q3, grouped charts and missing values, review reload',
  );
  await logout();
  await auth(true, crypto.randomUUID() + '@example.test');
  await wait('.profile:not([inert])');
  assert.equal(await p.inputValue('#grade'), '');
  assert.equal(await p.isChecked('#voice'), false);
  assert.equal(await p.isChecked('#hide-preview'), false);
  await click('.wordmark');
  await wait('[aria-busy=false]');
  assert.equal(await p.locator('#recent-practice a').count(), 0);
  await logout();
  await auth(false);
  await wait('.profile:not([inert])');
  assert.equal(await p.inputValue('#grade'), 'IH');
  await click('.wordmark');
  await wait('#recent-practice a');
  assert.equal(await p.locator('#recent-practice a').count(), 3);
  console.log('PASS real local signup, logout cancel/confirm, 401, account isolation, login restoration');
  await p.evaluate(async (data) => {
    const { save } = await import('/src/toeic/store.ts');
    const takes = [3, 4].map((n) => ({
      id: crypto.randomUUID(),
      question: 's1q' + n,
      result: { ...data['s1q' + n], wpm: n * 10 },
      elapsed: 5000,
    }));
    const run = {
      id: crypto.randomUUID(),
      created: Date.now(),
      mode: 'mock',
      questions: takes.map((t) => t.question),
      timed: true,
      complete: false,
      takes,
    };
    for (const t of takes) await save(run, t, new Blob(['QA'], { type: 'audio/wav' }));
  }, data);
  await p.reload();
  await wait('[aria-busy=false]');
  assert.match(await p.innerText('#topic'), /Q4/);
  await click('.week a');
  await wait('#graph svg');
  assert.equal(await p.innerText('#first'), '30 WPM');
  assert.equal(await p.innerText('#last'), '40 WPM');
  assert.match(await p.innerText('#note'), /35 WPM/);
  console.log('PASS mock order, latest same-run take, group mean, first and last measurements');
  await click('.site-nav nav a:first-child');
  await wait('#project-name');
  await p.fill('#project-name', '발표 연습');
  await click('#start-session');
  await wait('#focus-chip-group');
  await p.locator('#focus-chip-group label').first().click();
  await click('#start-session');
  await wait('#mode-picker button:enabled');
  assert.equal(await p.locator('#mode-picker button').first().getAttribute('data-mode'), 'avatar');
  assert.deepEqual(await p.evaluate(() => [...calls, ...qaSpeech]), []);
  assert.deepEqual(errors, []);
  console.log('PASS free practice setup, preferred mode, no automatic permissions');
  const { p: live } = await setup(b);
  for (const [path, start, active] of [
    ['english.html?exam=opic', '#actions button', 'recording'],
    ['toeic.html?timed=false', '#controls .btn-primary', 'answer'],
    ['practice.html?project=QA', '#btn-start:enabled', 'recording'],
  ]) {
    await live.goto(base + path);
    if (path.startsWith('practice')) await live.click('[data-mode=voice]:enabled');
    await live.click(start);
    await live.waitForSelector('[data-state=' + active + ']');
    let cancelled = false;
    live.once('dialog', async (d) => {
      cancelled = d.type() === 'beforeunload';
      await d.dismiss();
    });
    await live.click('.wordmark', { noWaitAfter: true });
    await live.waitForTimeout(450);
    assert(cancelled);
    assert.equal(await live.getAttribute('body', 'data-state'), active);
    live.once('dialog', (d) => d.accept());
    await live.click('.wordmark');
    await live.waitForSelector('.home');
    assert(
      (await live.evaluate(() => JSON.parse(sessionStorage.lastTracks))).tracks.every(
        (t) => t[1] === 'ended',
      ),
    );
    console.log('PASS leave guard, cancel, release', path);
  }
} catch (e) {
  console.log(p.url(), (await p.innerText('body')).slice(-280), errors);
  throw e;
} finally {
  await b.close();
}
