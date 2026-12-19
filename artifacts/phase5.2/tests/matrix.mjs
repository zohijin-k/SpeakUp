// Layout matrix for Phase 5.2: every changed screen and state at seven sizes, with seeded real
// Phase 5.1 analysis results (the analysis itself is not run here: see journey.mjs for that).
// Fails on page scroll, horizontal overflow, clipped panels, unreachable controls and small touch targets.
// node matrix.mjs [scene-prefix ...]
import { browser, setup, seedToeic, seedOpic, seedReports, seedLegacy, legacyFile, audit, sizes, dir, assert, fs } from './kit.mjs';
const only = process.argv.slice(2);
const want = (name) => !only.length || only.some((x) => name.startsWith(x));
const b = await browser();
const log = [];
const failures = [];
const say = (line) => {
  log.push(line);
  console.log(line);
};
async function sweep(p, name, check) {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(200);
    const issues = await audit(p);
    const bad = issues.filter((x) => !x.startsWith('scroll '));
    const extra = check ? await check(width, height) : '';
    say(name + ' ' + width + 'x' + height + ' ' + JSON.stringify(issues) + (extra ? ' ' + extra : ''));
    if (bad.length) failures.push(name + ' ' + width + 'x' + height + ' ' + bad.join(', '));
  }
  await p.setViewportSize({ width: 1440, height: 900 });
}
// The primary action of a screen is inside the viewport and not covered.
const reachable = (p, selector) =>
  p.evaluate((selector) => {
    const el = [...document.querySelectorAll(selector)].find((x) => x.offsetWidth);
    if (!el) return 'missing ' + selector;
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= 0 && r.bottom <= innerHeight && el.contains(hit) ? '' : 'unreachable ' + selector;
  }, selector);
try {
  const { p, trace, root } = await setup(b);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const open = async (path, selector) => {
    await p.goto(root + 'home.html');
    await p.goto(root + path);
    await p.waitForSelector(selector);
    await p.waitForTimeout(300);
  };
  const primary = (selector) => async () => {
    const miss = await reachable(p, selector);
    if (miss) failures.push(miss);
    return miss || 'primary ok';
  };
  const toeic = await seedToeic(p, [
    { id: 't20', hours: 30 },
    { id: 't09', hours: 26 },
    { id: 't19', hours: 20 },
    { id: 't03', hours: 6 },
    { id: 't24', hours: 2 },
  ]);
  const opic = await seedOpic(p, [
    { id: 'o17', hours: 28 },
    { id: 'o04', hours: 12 },
    { id: 'o03', hours: 5 },
    { id: 'o23', hours: 1 },
  ]);
  await seedReports(p);
  const review = (id) => open('toeic.html#run=' + id + '&take=0', '#surface .switches');

  if (want('home')) {
    await open('home.html', '#recent-practice[aria-busy=false]');
    await sweep(p, 'home-records', primary('#home-action'));
  }
  if (want('records')) {
    await open('dashboard.html', '#reports');
    await sweep(p, 'records');
    await open('dashboard.html#growth', '#graph svg');
    await sweep(p, 'growth', async () => {
      // Axis labels are round numbers and the unit is printed on the graph.
      const ticks = await p.$$eval('#graph svg text[text-anchor=end]', (n) => n.map((x) => x.textContent));
      assert(ticks.every((t) => /^\d+(\.\d{1,2})?$/.test(t) && Number(t) % 0.25 === 0), ticks.join());
      assert.equal(await p.locator('#graph svg .unit').count(), 1);
      return 'ticks ' + ticks.join('/');
    });
  }
  if (want('toeic')) {
    await open('toeic.html', '.strip');
    await sweep(p, 'toeic-drill', primary('#controls .btn-primary'));
    await open('toeic.html?mock=1', '#data table');
    assert.deepEqual(
      await p.$$eval('#data thead th', (n) => n.map((x) => x.textContent)),
      ['문항', '유형', '준비 시간', '답변 시간'],
    );
    say('toeic-mock rows ' + JSON.stringify(await p.$$eval('#data tbody tr', (n) => n.map((x) => x.innerText.replace(/\s+/g, ' ')))));
    await sweep(p, 'toeic-mock', primary('#controls .btn-primary'));
    await open('toeic.html#history', '.entry');
    await sweep(p, 'toeic-records');
    for (const [name, id] of [
      ['toeic-review-clean', toeic[3]],
      ['toeic-review-check', toeic[4]],
      ['toeic-review-grammar', toeic[0]],
      ['toeic-review-long', toeic[2]],
    ]) {
      await review(id);
      await p.waitForSelector('.focus');
      await sweep(p, name, primary('#controls .btn-primary'));
    }
    await review(toeic[4]);
    await click('전사');
    await sweep(p, 'toeic-transcript');
    await click('전사 확인·수정');
    await p.waitForSelector('textarea');
    await sweep(p, 'toeic-confirm', primary('#controls .btn-primary'));
    await review(toeic[4]);
    await click('측정');
    await sweep(p, 'toeic-metrics');
    await click('비교');
    await p.waitForSelector('#data audio');
    await sweep(p, 'toeic-compare');
    await review(toeic[3]);
    await click('비교');
    await p.waitForSelector('#data audio');
    await sweep(p, 'toeic-compare-single');
  }
  if (want('opic')) {
    await open('english.html?exam=opic', '#interview .choices');
    await sweep(p, 'opic-home');
    await click('관심 주제 설정');
    await p.waitForSelector('.survey');
    await sweep(p, 'opic-interests', primary('.foot .btn-primary'));
    await open('english.html?exam=opic', '#interview .choices');
    await click('모의고사');
    await p.waitForSelector('.survey');
    for (const box of await p.locator('input[name=topic]').all()) await box.check();
    await sweep(p, 'opic-survey-all', async (width) => {
      const miss = await reachable(p, '.foot .btn-primary');
      if (miss) failures.push(miss);
      // Group names never run into the choices beside them.
      const overlap = await p.evaluate(() =>
        [...document.querySelectorAll('.survey section')].filter((s) => {
          const a = s.querySelector('h2').getBoundingClientRect();
          const c = s.querySelector('label').getBoundingClientRect();
          return a.right > c.left + 1 && a.bottom > c.top + 1 && a.top < c.bottom - 1;
        }).length,
      );
      if (overlap) failures.push('survey label overlap at ' + width);
      return (miss || 'primary ok') + ' picked ' + (await p.locator('#picked').innerText()) + ' overlap ' + overlap;
    });
    await p.locator('.foot .btn-primary').click();
    await p.waitForSelector('#interview .tiles');
    await sweep(p, 'opic-level');
    await open('english.html?exam=opic&run=' + opic[3] + '&take=0', '#answer');
    await sweep(p, 'opic-review', primary('.foot .btn-primary'));
    await open('english.html?exam=opic&run=' + opic[2] + '&take=0', '#answer');
    await sweep(p, 'opic-review-check', primary('.foot .btn-primary'));
    await open('english.html?exam=opic&records', '#interview .line');
    await sweep(p, 'opic-records');
  }
  if (want('report')) {
    for (const mode of ['camera', 'voice', 'avatar']) {
      const id = JSON.parse(fs.readFileSync('.venv/phase52-' + mode + '.json', 'utf8')).session.attempt;
      await open('report.html?session=' + encodeURIComponent(id), '#replay');
      await sweep(p, 'report-' + mode + '-coaching', primary('#retry-link'));
      await p.click('[data-report=timeline]');
      await p.waitForTimeout(400);
      await sweep(p, 'report-' + mode + '-timeline');
      await p.click('[data-report=metrics]');
      await p.waitForTimeout(300);
      await sweep(p, 'report-' + mode + '-metrics');
    }
  }
  if (want('free')) {
    await open('practice.html?project=발표%20연습&goal=말%20속도,침묵%20구간', 'button[data-mode]:enabled');
    await sweep(p, 'free-picker');
    await p.click('button[data-mode=voice]');
    await p.waitForSelector('#btn-start:enabled');
    await sweep(p, 'free-voice-ready', primary('#btn-start'));
    await p.goto(root + 'home.html');
  }
  assert.deepEqual(trace.errors, []);
  await p.context().close();

  if (want('empty')) {
    const fresh = await setup(b);
    for (const [name, path, selector] of [
      ['empty-home', 'home.html', '#recent-practice[aria-busy=false]'],
      ['empty-records', 'dashboard.html', '#reports'],
      ['empty-growth', 'dashboard.html#growth', '#graph'],
      ['empty-toeic-records', 'toeic.html#history', '#surface'],
      ['empty-opic-home', 'english.html?exam=opic', '#interview .choices'],
      ['empty-opic-records', 'english.html?exam=opic&records', '#interview'],
      ['empty-profile', 'profile.html', '#goal'],
    ]) {
      await fresh.p.goto(fresh.root + 'home.html');
      await fresh.p.goto(fresh.root + path);
      await fresh.p.waitForSelector(selector);
      await fresh.p.waitForTimeout(500);
      await sweep(fresh.p, name);
    }
    // A new account is offered one way into OPIc practice: the earlier drill link needs saved answers.
    await fresh.p.goto(fresh.root + 'english.html?exam=opic');
    await fresh.p.waitForSelector('#interview .choices');
    await fresh.p.waitForTimeout(500);
    assert.equal(await fresh.p.locator('#earlier-drill').isVisible(), false);
    say('empty-opic-home earlier drill link hidden');
    assert.deepEqual(fresh.trace.errors, []);
    await fresh.p.context().close();
  }
  // An account that holds answers of the earlier OPIc drill, stored by the Frontend V1 source.
  if (want('legacy') && fs.existsSync(legacyFile)) {
    const old = await setup(b);
    const q = old.p;
    const miss = (selector) => async () => {
      const m = await reachable(q, selector);
      if (m) failures.push(m);
      return m || 'primary ok';
    };
    await q.goto(old.root + 'home.html');
    const items = await seedLegacy(q);
    await q.goto(old.root + 'english.html?exam=opic');
    await q.waitForSelector('#earlier-drill:visible');
    await sweep(q, 'opic-home-legacy');
    await q.goto(old.root + 'english.html?exam=opic&id=' + items[0].id);
    await q.waitForSelector('[data-state=results] #data .answer-text');
    await q.getByRole('button', { name: '다른 답변', exact: true }).waitFor();
    await sweep(q, 'opic-legacy-answer', miss('#actions .btn-primary'));
    await q.goto(old.root + 'english.html?exam=opic&id=' + items[2].id);
    await q.waitForSelector('[data-state=pending] audio');
    await sweep(q, 'opic-legacy-pending', miss('#actions .btn-primary'));
    assert.deepEqual(old.trace.errors, []);
    await q.context().close();
  }
  if (want('fault')) {
    for (const [name, fault, mode] of [
      ['fault-avatar-model', 'model', 'avatar'],
      ['fault-camera-denied', 'denyCamera', 'camera'],
      ['fault-mic-denied', 'denyMic', 'voice'],
    ]) {
      const broken = await setup(b, 'after', fault);
      const q = broken.p;
      await q.goto(broken.root + 'practice.html?project=발표%20연습&goal=말%20속도');
      await q.waitForSelector('button[data-mode]:enabled');
      await q.click('button[data-mode=' + mode + ']');
      await q.waitForSelector('#recovery:not([hidden])', { timeout: 90000 });
      await sweep(q, name);
      const state = await q.evaluate(() => ({
        badge: document.querySelector('.record-badge').innerText.trim(),
        dot: getComputedStyle(document.querySelector('.record-badge span')).backgroundColor,
        status: document.querySelector('#status').innerText,
        live: [...window.testTracks].filter((t) => t.readyState === 'live').map((t) => t.kind),
        calls: window.audit.calls.length,
      }));
      say(name + ' state ' + JSON.stringify(state));
      // A failure is never shown in green, and the camera is not opened behind the user's back.
      assert.equal(state.badge, '오류');
      assert.equal(state.dot, 'rgb(197, 47, 54)');
      assert.deepEqual(state.live, []);
      assert.equal(state.calls, 1);
      await q.context().close();
    }
  }
  if (want('guest')) {
    const guest = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await guest.route('https://**/*', (r) => r.abort());
    await guest.goto(root + 'home.html');
    await guest.waitForSelector('.home .guide');
    await sweep(guest, 'guest-home');
    // The guide sits on the page once; the header does not offer the same guide again.
    assert.equal(await guest.locator('.home a[href="#guide"]').isVisible(), false);
    assert.equal(await guest.locator('.guide').count(), 1);
    say('guest-home one guide, no duplicate header link');
    await guest.context().close();
  }
} finally {
  fs.writeFileSync(dir + 'evidence/matrix' + (only.length ? '-' + only.join('-') : '') + '.log', log.join('\n') + '\n');
  await b.close();
}
assert.deepEqual(failures, []);
console.log('PASS layout matrix', log.length, 'rows, no page scroll, overflow, clipping, unreachable or undersized controls');
