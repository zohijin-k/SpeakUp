// Development check of the Phase 6 validation environment. Not a real-learner result.
//
// Runs against the "check" profile only (http://127.0.0.1:28000, temporary database, its own data
// folder). The browser is headless and muted, the microphone is a Web Audio stream fed with synthetic
// speech from the Phase 5.1 sample set, and no camera is requested. Nothing is mocked on the server:
// recordings go through MediaRecorder, local Whisper base and local Ollama.
//
//   bash artifacts/phase6/run/speakup.sh start check
//   bash artifacts/phase4.3/tests/run.sh artifacts/phase6/tests/pipeline.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { launch } from '../../phase1.1/tests/silent.mjs';

const app = 'http://127.0.0.1:28000/';
const desk = 'http://127.0.0.1:28090/';
const data = '.venv/phase6-check';
const log = [];
const say = (...parts) => {
  const line = parts.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  log.push(line);
  console.log(line);
};
const rows = fs.readFileSync('artifacts/phase5.1/evidence/final-after.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const clips = Object.fromEntries(
  ['t20', 't09', 'o23', 'o04'].map((id) => {
    const r = rows.find((x) => x.id === id);
    const clip = fs.readFileSync('artifacts/phase5.1/evidence/final/' + id + '.webm');
    assert.equal(createHash('sha256').update(clip).digest('hex'), r.sha);
    return [id, { r, encoded: clip.toString('base64') }];
  }),
);
const sh = (...args) => execFileSync('bash', ['artifacts/phase6/run/speakup.sh', ...args], { encoding: 'utf8' });
const py = (...args) => execFileSync('.venv/bin/python', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
const json = async (url, body) => {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
};

assert.equal((await json(app + 'api/health/db')).status, 200, 'start the check profile first');
assert.equal((await json(desk + 'api/items')).body.length, 0, 'the check data folder must be empty');
const b = await launch();
const seen = new Set();
try {
  const context = await b.newContext({ viewport: { width: 1440, height: 900 } });
  // No request may leave this computer or reach the learner's own server on port 8000.
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    seen.add(url.origin);
    return url.hostname === '127.0.0.1' && ['28000', '28090'].includes(url.port) ? route.continue() : route.abort();
  });
  await context.addInitScript((clips) => {
    const prior = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const start = MediaRecorder.prototype.start;
    let ctx, out;
    const count = (key) => localStorage.setItem('qa-' + key, String(Number(localStorage.getItem('qa-' + key) || 0) + 1));
    window.qa = {};
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (c.video) {
        count('video');
        return prior(c);
      }
      ctx = new AudioContext();
      out = ctx.createMediaStreamDestination();
      count('streams');
      return out.stream;
    };
    MediaRecorder.prototype.start = function (...args) {
      count('recordings');
      const name = localStorage.qaClip;
      if (ctx && name)
        ctx.decodeAudioData(Uint8Array.from(atob(clips[name]), (ch) => ch.charCodeAt(0)).buffer).then((buffer) => {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(out);
          source.start(ctx.currentTime + 0.5);
          window.qa.playing = buffer.duration;
        });
      return start.apply(this, args);
    };
  }, Object.fromEntries(Object.entries(clips).map(([id, c]) => [id, c.encoded])));
  const p = await context.newPage();
  p.setDefaultTimeout(30000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const use = (id) => p.evaluate((id) => ((window.qa.playing = 0), localStorage.setItem('qaClip', id)), id);
  const speak = async (id) => {
    await p.waitForFunction(() => window.qa.playing > 0);
    await p.waitForTimeout((clips[id].r.auto.metrics.seconds + 1.6) * 1000);
  };
  // Stored answers and the hash of each recording, read with the plain IndexedDB API.
  const stored = () =>
    p.evaluate(async () => {
      const uid = (await (await fetch('/api/auth/me')).json()).user.id;
      const names = (await indexedDB.databases()).map((d) => d.name);
      const open = (name) => new Promise((res, rej) => Object.assign(indexedDB.open(name), { onsuccess: (e) => res(e.target.result), onerror: (e) => rej(e.target.error) }));
      const all = (db, store) => new Promise((res, rej) => Object.assign(db.transaction(store).objectStore(store).getAll(), { onsuccess: (e) => res(e.target.result), onerror: (e) => rej(e.target.error) }));
      const get = (db, store, key) => new Promise((res, rej) => Object.assign(db.transaction(store).objectStore(store).get(key), { onsuccess: (e) => res(e.target.result), onerror: (e) => rej(e.target.error) }));
      const sha = async (blob) => (blob ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('') : null);
      const out = { names: names.sort(), toeic: [], opic: [] };
      if (names.includes('speakup-toeic-v1:' + uid)) {
        const db = await open('speakup-toeic-v1:' + uid);
        for (const run of (await all(db, 'runs')).sort((a, b) => a.created - b.created))
          for (const take of run.takes)
            out.toeic.push({ id: take.id, auto: take.result?.text ?? null, confirmed: take.confirmed?.text ?? null, sha: await sha(await get(db, 'audio', take.id)) });
        db.close();
      }
      if (names.includes('speakup-opic-v1:' + uid)) {
        const db = await open('speakup-opic-v1:' + uid);
        for (const run of (await all(db, 'runs')).sort((a, b) => a.created - b.created))
          for (const a of run.answers)
            out.opic.push({ id: a.id, auto: a.result?.text ?? null, confirmed: a.confirmed?.text ?? null, sha: await sha(await get(db, 'clips', a.id)) });
        db.close();
      }
      return out;
    });

  // 1. Sign up through the real screen, then reload: the session stays.
  const mail = 'check-' + Date.now() + '@example.invalid';
  await p.goto(app + 'create-project.html?return=home', { waitUntil: 'networkidle' });
  await p.fill('#email', mail);
  await p.fill('#password', 'check-only-pass');
  await p.click('#signup-btn');
  await p.click('#signup-submit');
  await p.waitForURL('**/home.html');
  await p.reload();
  assert.equal((await p.evaluate(async () => (await fetch('/api/auth/me')).status)), 200);
  say('PASS sign-up on the real screen, session kept after reload');

  // 2. The export page on an account without recordings creates no browser database.
  const before = await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort());
  await p.goto(app + 'phase6-export.html');
  await p.waitForFunction(() => !document.getElementById('who').textContent.includes('확인하고'));
  await click('답변 찾기');
  await p.waitForFunction(() => document.getElementById('status').textContent.includes('없습니다'));
  assert.deepEqual(await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort()), before);
  say('PASS export page without recordings: nothing found, no browser database created', before);

  // 3. TOEIC Speaking: record, analyse, confirm the transcript, retry the same question.
  await p.goto(app + 'toeic.html?question=s5q5&timed=false');
  await p.waitForSelector('.strip');
  await use('t20');
  await click('녹음 시작');
  await p.waitForSelector('body[data-state=answer]', { timeout: 60000 });
  await speak('t20');
  await click('녹음 종료');
  let t = Date.now();
  await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
  const wait1 = (Date.now() - t) / 1000;
  let s = await stored();
  assert.equal(s.toeic.length, 1);
  const first = s.toeic[0];
  assert(first.auto && first.sha);
  await p.locator('#data').getByRole('button', { name: /^(녹음과 전사 확인|전사 수정)$/ }).click();
  await p.waitForSelector('#data.confirm textarea');
  await p.fill('textarea', clips.t20.r.text);
  await click('확인 후 분석');
  await p.getByText('확인한 전사', { exact: true }).first().waitFor({ timeout: 240000 });
  await p.waitForSelector('.review-flow .focus');
  await use('t09');
  await click('다시 연습');
  await p.waitForSelector('body[data-state=answer]', { timeout: 60000 });
  await speak('t09');
  await click('녹음 종료');
  await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
  s = await stored();
  assert.equal(s.toeic.length, 2);
  assert.deepEqual([s.toeic[0].sha, s.toeic[0].auto, s.toeic[0].confirmed], [first.sha, first.auto, clips.t20.r.text]);
  say('PASS toeic: 2 recordings analysed with local Whisper base, 1 transcript confirmed, first take unchanged', { wait_seconds: +wait1.toFixed(1) });

  // 4. OPIc: the recording is stored before analysis and survives a reload; then analyse and retry.
  const question = await p.evaluate(async () => (await (await fetch('/api/opic')).json()).find((q) => q.question_id === 'op-park-03'));
  const record = async (id) => {
    await use(id);
    await p.goto(app + 'english.html?exam=opic');
    await p.waitForSelector('#interview .choices');
    await p.locator('.choices .option', { hasText: question.topic }).first().click();
    await p.locator('.choices .option', { hasText: question.subtopic }).first().click();
    await p.waitForSelector('body[data-state=ready]');
    await click('답변 녹음 시작');
    await p.waitForSelector('body[data-state=recording]');
    await speak(id);
    await click('녹음 종료');
    await p.waitForSelector('#answer', { timeout: 30000 });
  };
  await record('o23');
  s = await stored();
  assert.equal(s.opic.length, 1);
  const saved = s.opic[0];
  assert(saved.sha && saved.auto === null);
  p.once('dialog', (d) => d.accept());
  await p.reload();
  await p.waitForLoadState('networkidle');
  s = await stored();
  assert.deepEqual([s.opic.length, s.opic[0].sha], [1, saved.sha]);
  say('PASS opic: recording stored before analysis and kept after a reload');
  await record('o04');
  t = Date.now();
  await click('저장 답변 분석 · 1');
  await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
  const wait2 = (Date.now() - t) / 1000;
  s = await stored();
  assert.equal(s.opic.length, 2);
  assert(s.opic[1].auto);
  say('PASS opic: second recording analysed (Whisper base, Ollama review)', { wait_seconds: +wait2.toFixed(1) });

  // 5. Restart the services. Login, records and recordings are still there.
  const kept = await stored();
  say(sh('restart', 'check').includes('학습 화면') ? 'services restarted' : 'restart output unexpected');
  await p.goto(app + 'toeic.html#history');
  await p.waitForSelector('.entry');
  assert.equal(await p.locator('.entry').count(), 2);
  assert.equal(await p.evaluate(async () => (await fetch('/api/auth/me')).status), 200);
  assert.deepEqual(await stored(), kept);
  await p.goto(app + 'english.html?exam=opic&records');
  await p.waitForSelector('#interview .line');
  say('PASS restart: still signed in, 2 TOEIC and 2 OPIc answers with identical recordings');

  // 6. Export with consent, then the desk holds exactly the same recordings.
  await p.goto(app + 'phase6-export.html');
  await p.waitForFunction(() => !document.getElementById('who').textContent.includes('확인하고'));
  await click('답변 찾기');
  await p.waitForSelector('#list tbody tr');
  assert.equal(await p.locator('#list tbody tr').count(), 4);
  assert(await p.locator('#send').isDisabled(), 'no export without consent');
  await p.check('#consent');
  await click('내보내기');
  await p.waitForFunction(() => /복사했습니다|완료/.test(document.getElementById('status').textContent), null, { timeout: 60000 });
  assert.deepEqual(await stored(), kept, 'export only reads');
  const items = (await json(desk + 'api/items')).body;
  assert.equal(items.length, 4);
  for (const row of [...kept.toeic, ...kept.opic]) {
    const clip = fs.readFileSync(data + '/clips/' + row.id);
    assert.equal(createHash('sha256').update(clip).digest('hex'), row.sha);
  }
  assert.deepEqual(items.filter((i) => i.exam === 'toeic').map((i) => i.attempt), [1, 2]);
  assert.equal(fs.statSync(data).mode & 0o777, 0o700);
  say('PASS export: 4 answers copied after consent, recordings byte-identical, first and second attempt numbered, folder is owner-only');

  // 7. Desk: nothing the system produced is visible before a person writes the reference.
  const id1 = kept.toeic[0].id;
  const blind = (await json(desk + 'api/item/' + id1)).body;
  assert(!JSON.stringify(blind).includes(first.auto) && blind.review === null);
  assert.equal((await json(desk + 'api/judgement/' + id1, { answers: {} })).status, 409);
  const d = await context.newPage();
  d.setDefaultTimeout(20000);
  d.on('pageerror', (e) => errors.push(e.message));
  await d.goto(desk);
  await d.waitForSelector('#rows tr');
  const sample = { [kept.toeic[0].id]: 't20', [kept.toeic[1].id]: 't09', [kept.opic[0].id]: 'o23', [kept.opic[1].id]: 'o04' };
  const marks = { t20: "didn't ran => didn't run", t09: 'He work => He works', o23: "didn't saw => didn't see", o04: '' };
  for (const [n, row] of items.entries()) {
    await d.locator('#rows tr').nth(n).click();
    await d.waitForSelector('#item:not([hidden])');
    assert(await d.locator('#review').isHidden());
    await d.waitForFunction(() => document.getElementById('player').readyState >= 1);
    const key = sample[row.id];
    if (n === 0) {
      // A marked expression that is not in the transcript is refused.
      await d.fill('#text', clips[key].r.text);
      await d.fill('#p-error', 'He go => He goes');
      await d.click('#save');
      await d.waitForFunction(() => document.getElementById('saved').textContent.includes('전사에 없는'));
    }
    await d.fill('#text', clips[key].r.text);
    await d.fill('#p-error', marks[key]);
    await d.fill('#p-negation', /didn't/.test(clips[key].r.text) ? "didn't" : '');
    await d.fill('#rater', 'dev-check');
    await d.click('#save');
    await d.waitForFunction(() => document.getElementById('saved').textContent.includes('저장했습니다'));
    await d.click('#back');
  }
  say('PASS desk: blind until a reference is saved, 4 synthetic reference transcripts written, unknown marked expression refused');

  // 8. Model runs and review sheets, then the two-step review on the desk.
  for (const model of ['base', 'small', 'medium']) say('stt', py('artifacts/phase6/tools/stt.py', '--data', data, '--model', model).trim().split('\n').at(-1));
  say('evaluate', py('artifacts/phase6/tools/evaluate.py', '--data', data).trim());
  await d.reload();
  await d.waitForSelector('#rows tr');
  for (let n = 0; n < 4; n++) {
    await d.locator('#rows tr').nth(n).click();
    await d.waitForSelector('#review:not([hidden])');
    const steps = d.locator('#steps > div');
    assert.equal(await steps.count(), 3);
    assert(await steps.nth(1).isHidden(), 'the system output stays hidden until the first step is answered');
    for (let k = 0; k < 3; k++) {
      const names = await steps.nth(k).locator('input[type=radio]').evaluateAll((l) => [...new Set(l.map((x) => x.name))]);
      for (const name of names) await steps.nth(k).locator('input[name="' + name + '"]').first().check();
      if (k < 2) await steps.nth(k).getByRole('button').click();
    }
    await d.click('#judge');
    await d.waitForFunction(() => document.getElementById('judged').textContent.includes('저장했습니다'));
    await d.click('#back');
  }
  await d.click('nav button[data-view=note]');
  await d.fill('#n-when', 'dev check');
  await d.fill('#n-device', 'virtual microphone, headless Chrome');
  await d.click('#note-save');
  await d.waitForFunction(() => document.getElementById('note-saved').textContent.includes('저장했습니다'));
  const report = py('artifacts/phase6/tools/report.py', '--data', data);
  fs.writeFileSync(data + '/report.txt', report);
  for (const part of ['# 수집 범위', '# 음성 인식', '## 토익스피킹', '## 오픽', '# 첫 답변과 재연습', '세션 기록 1건']) assert(report.includes(part), part);
  for (const key of ['t20', 't09', 'o23', 'o04']) assert(!report.includes(clips[key].r.text), 'the report prints no transcript');
  say('PASS review flow: 4 review sheets answered in order, report built with counts only (' + report.split('\n').length + ' lines, kept in the check folder)');

  // 9. Deleting the copied material leaves the learner records in the app untouched.
  d.once('dialog', (x) => x.accept());
  await d.click('nav button[data-view=trash]');
  await d.click('#purge');
  await d.waitForFunction(() => document.getElementById('purged').textContent.includes('지웠습니다'));
  assert.equal((await json(desk + 'api/items')).body.length, 0);
  assert.equal(fs.readdirSync(data + '/clips').length, 0);
  assert.deepEqual(await stored(), kept);
  say('PASS delete: copied recordings, transcripts and notes removed; records inside the app unchanged');

  const qa = await p.evaluate(() => Object.fromEntries(['streams', 'recordings', 'video'].map((k) => [k, Number(localStorage.getItem('qa-' + k) || 0)])));
  assert.equal(qa.video, 0);
  assert.deepEqual(errors, []);
  assert.deepEqual([...seen].sort(), ['http://127.0.0.1:28000', 'http://127.0.0.1:28090']);
  say('virtual microphone only', qa, 'origins contacted', [...seen].sort());
} finally {
  fs.mkdirSync('artifacts/phase6/evidence', { recursive: true });
  fs.writeFileSync('artifacts/phase6/evidence/pipeline.log', log.join('\n') + '\n');
  await b.close();
}
