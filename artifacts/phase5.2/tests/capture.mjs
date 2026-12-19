// Before/after captures of the screens Phase 5.2 changes, at identical sizes.
// node capture.mjs before|after [scene-prefix ...]
import { browser, setup, seedToeic, seedOpic, seedReports, seedLegacy, legacyFile, audit, dir, assert, fs } from './kit.mjs';
const stage = process.argv[2];
assert(['before', 'after'].includes(stage));
const only = process.argv.slice(3);
const wide = [1440, 900],
  phone = [390, 844],
  small = [320, 568];
const b = await browser();
const log = [];
try {
  const { p, trace, root } = await setup(b, stage);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const open = async (path, selector) => {
    await p.goto(root + 'home.html');
    await p.goto(root + path);
    await p.waitForSelector(selector);
  };
  async function shots(name, list = [wide, phone]) {
    for (const [width, height] of list) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(220);
      const issues = await audit(p);
      log.push(name + ' ' + width + 'x' + height + ' ' + JSON.stringify(issues));
      await p.screenshot({
        path: dir + stage + '/' + name + '-' + width + 'x' + height + '.jpg',
        quality: 80,
        type: 'jpeg',
      });
    }
    await p.setViewportSize({ width: wide[0], height: wide[1] });
  }
  const want = (name) => !only.length || only.some((x) => name.startsWith(x));

  // Real Phase 5.1 results: an answer with nothing to correct, one with a grammar candidate and an
  // uncertain region, a long answer, and three takes of the same question.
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
  const review = async (id) => {
    await open('toeic.html#run=' + id + '&take=0', '#surface .switches');
  };

  if (want('opic-interests')) {
    await open('english.html?exam=opic', '#interview .choices');
    await click('관심 주제 설정');
    await p.waitForSelector('.survey');
    await shots('opic-interests', [wide, phone, small]);
  }
  if (want('opic-survey')) {
    await open('english.html?exam=opic', '#interview .choices');
    await click('모의고사');
    await p.waitForSelector('.survey');
    await shots('opic-survey', [wide, phone, small]);
    for (const box of await p.locator('input[name=topic]').all()) await box.check();
    await shots('opic-survey-all', [phone, small]);
    await p.locator('.btn-primary').last().click();
    await p.waitForSelector('#interview .tiles');
    await shots('opic-level', [phone, small]);
  }
  if (want('toeic-review')) {
    await review(toeic[3]);
    await p.waitForSelector('.review-grid,.focus');
    await shots('toeic-review-clean');
    await review(toeic[4]);
    await p.waitForSelector('.review-grid,.focus');
    await shots('toeic-review-check');
    await review(toeic[0]);
    await p.waitForSelector('.review-grid,.focus');
    await shots('toeic-review-grammar');
    await review(toeic[2]);
    await p.waitForSelector('.review-grid,.focus');
    await shots('toeic-review-long', [wide, phone, small]);
  }
  if (want('toeic-transcript')) {
    await review(toeic[4]);
    await click('전사');
    await p.waitForTimeout(200);
    await shots('toeic-transcript');
    await click('전사 확인·수정');
    await p.waitForSelector('textarea');
    await shots('toeic-confirm');
  }
  if (want('toeic-metrics')) {
    await review(toeic[4]);
    await click('측정');
    await p.waitForTimeout(200);
    await shots('toeic-metrics');
  }
  if (want('toeic-compare')) {
    await review(toeic[4]);
    await click('비교');
    await p.waitForSelector('#data audio');
    await shots('toeic-compare');
    await review(toeic[3]);
    await click('비교');
    await p.waitForSelector('#data audio');
    await shots('toeic-compare-single');
  }
  if (want('opic-review')) {
    await open('english.html?exam=opic&run=' + opic[3] + '&take=0', '#answer');
    await shots('opic-review');
    await open('english.html?exam=opic&run=' + opic[2] + '&take=0', '#answer');
    await shots('opic-review-check', [wide, phone, small]);
    await open('english.html?exam=opic&records', '#interview .line');
    await shots('opic-records');
  }
  if (want('report') && fs.existsSync('.venv/phase52-voice.json')) {
    for (const mode of ['camera', 'voice', 'avatar']) {
      if (!fs.existsSync('.venv/phase52-' + mode + '.json')) continue;
      const id = JSON.parse(fs.readFileSync('.venv/phase52-' + mode + '.json', 'utf8')).session.attempt;
      await open('report.html?session=' + encodeURIComponent(id), '#replay');
      await p.waitForTimeout(500);
      await shots('report-' + mode + '-coaching');
      if (mode === 'avatar') continue;
      await p.click('[data-report=timeline]');
      await p.waitForTimeout(500);
      await shots('report-' + mode + '-timeline');
      await p.click('[data-report=metrics]');
      await p.waitForTimeout(300);
      await shots('report-' + mode + '-metrics');
    }
  }
  if (want('toeic-mock')) {
    await open('toeic.html?mock=1', '#data table');
    await shots('toeic-mock');
    await open('toeic.html', '.strip');
    await shots('toeic-drill');
    await open('toeic.html#history', '.entry');
    await shots('toeic-records');
  }
  if (want('records')) {
    await open('dashboard.html', '#reports');
    await p.waitForTimeout(500);
    await shots('records');
    await open('dashboard.html#growth', '#graph');
    await p.waitForTimeout(700);
    await shots('growth');
    await open('home.html', '#recent-practice[aria-busy=false]');
    await shots('home-records');
  }
  if (want('free')) {
    await open('practice.html?project=발표%20연습&goal=말%20속도,침묵%20구간', 'button[data-mode]:enabled');
    await p.click('button[data-mode=voice]');
    await p.waitForSelector('#btn-start:enabled');
    await shots('free-voice');
    await p.click('#btn-start');
    await p.waitForSelector('#btn-stop:enabled');
    await p.waitForTimeout(2500);
    await shots('free-voice-recording');
    await p.click('#btn-stop');
    await p.waitForURL(/loading.html/);
  }
  if (want('report-menu') && fs.existsSync('.venv/phase52-camera.json')) {
    const id = JSON.parse(fs.readFileSync('.venv/phase52-camera.json', 'utf8')).session.attempt;
    await open('report.html?session=' + encodeURIComponent(id), '#replay');
    await p.setViewportSize({ width: phone[0], height: phone[1] });
    await p.waitForTimeout(300);
    await p.click('#more-actions');
    await p.waitForSelector('#exports:popover-open,#exports .btn:visible');
    await p.screenshot({ path: dir + stage + '/report-menu-390x844.jpg', quality: 80, type: 'jpeg' });
    await p.keyboard.press('Escape');
    await p.setViewportSize({ width: wide[0], height: wide[1] });
  }
  if (want('toeic-last')) {
    await open('toeic.html', '.strip');
    await p.locator('.strip button').last().click();
    await p.waitForTimeout(300);
    await shots('toeic-last');
  }
  assert.deepEqual(trace.errors, []);
  // A new account with nothing recorded.
  if (want('empty')) {
    const fresh = await setup(b, stage);
    const q = fresh.p;
    for (const [name, path, selector] of [
      ['empty-home', 'home.html', '#recent-practice[aria-busy=false]'],
      ['empty-records', 'dashboard.html', '#reports'],
      ['empty-growth', 'dashboard.html#growth', '#graph'],
      ['empty-toeic-records', 'toeic.html#history', '#surface'],
      ['empty-opic-records', 'english.html?exam=opic&records', '#interview'],
    ]) {
      await q.goto(fresh.root + 'home.html');
      await q.goto(fresh.root + path);
      await q.waitForSelector(selector);
      await q.waitForTimeout(600);
      for (const [width, height] of [wide, phone]) {
        await q.setViewportSize({ width, height });
        await q.waitForTimeout(220);
        log.push(name + ' ' + width + 'x' + height + ' ' + JSON.stringify(await audit(q)));
        await q.screenshot({ path: dir + stage + '/' + name + '-' + width + 'x' + height + '.jpg', quality: 80, type: 'jpeg' });
      }
    }
    assert.deepEqual(fresh.trace.errors, []);
    await q.close();
  }
  // An account that holds answers of the earlier OPIc drill: the way in, and one saved answer.
  if (want('opic-legacy') && fs.existsSync(legacyFile)) {
    const old = await setup(b, stage);
    const q = old.p;
    await q.goto(old.root + 'home.html');
    const items = await seedLegacy(q);
    for (const [name, path, selector] of [
      ['opic-legacy-entry', 'english.html?exam=opic&legacy', '#actions button'],
      ['opic-legacy-answer', 'english.html?exam=opic&id=' + items[0].id, '[data-state=results] #actions .btn-primary'],
    ]) {
      await q.goto(old.root + 'home.html');
      await q.goto(old.root + path);
      await q.waitForSelector(selector);
      await q.waitForTimeout(600);
      for (const [width, height] of [wide, phone]) {
        await q.setViewportSize({ width, height });
        await q.waitForTimeout(220);
        log.push(name + ' ' + width + 'x' + height + ' ' + JSON.stringify(await audit(q)));
        await q.screenshot({ path: dir + stage + '/' + name + '-' + width + 'x' + height + '.jpg', quality: 80, type: 'jpeg' });
      }
    }
    assert.deepEqual(old.trace.errors, []);
    await q.close();
  }
  // Device and model failures: the tracking model is withheld, or the microphone is refused.
  if (want('fault')) {
    for (const [name, fault, mode] of [
      ['fault-avatar-model', 'model', 'avatar'],
      ['fault-mic-denied', 'denyMic', 'voice'],
    ]) {
      const broken = await setup(b, stage, fault);
      const q = broken.p;
      await q.goto(broken.root + 'practice.html?project=발표%20연습&goal=말%20속도');
      await q.waitForSelector('button[data-mode]:enabled');
      await q.click('button[data-mode=' + mode + ']');
      await q.waitForSelector('#recovery:not([hidden])', { timeout: 90000 });
      for (const [width, height] of [wide, phone]) {
        await q.setViewportSize({ width, height });
        await q.waitForTimeout(220);
        log.push(name + ' ' + width + 'x' + height + ' ' + JSON.stringify(await audit(q)));
        await q.screenshot({ path: dir + stage + '/' + name + '-' + width + 'x' + height + '.jpg', quality: 80, type: 'jpeg' });
      }
      const state = await q.evaluate(() => ({
        badge: document.querySelector('.record-badge').innerText.trim(),
        dot: getComputedStyle(document.querySelector('.record-badge span')).backgroundColor,
        status: document.querySelector('#status').innerText,
        video: [...window.testTracks].filter((t) => t.kind === 'video' && t.readyState === 'live').length,
        calls: window.audit.calls.length,
      }));
      log.push(name + ' state ' + JSON.stringify(state));
      await q.close();
    }
  }
  if (want('guest')) {
    const guest = await b.newPage({ viewport: { width: wide[0], height: wide[1] } });
    await guest.route('https://**/*', (r) => r.abort());
    await guest.goto(root + 'home.html');
    await guest.waitForSelector('.home');
    for (const [width, height] of [wide, phone]) {
      await guest.setViewportSize({ width, height });
      await guest.waitForTimeout(200);
      await guest.screenshot({
        path: dir + stage + '/guest-home-' + width + 'x' + height + '.jpg',
        quality: 80,
        type: 'jpeg',
      });
    }
  }
} finally {
  fs.writeFileSync(dir + 'evidence/capture-' + stage + (only.length ? '-' + only.join('-') : '') + '.log', log.join('\n') + '\n');
  await b.close();
}
console.log(log.join('\n'));
