// Can a learner get an answer back after a failure? Real screens, real local models, virtual microphone
// only, throwaway account. Faults are injected into the services, not into the page.
//
//   .venv/bin/python artifacts/phase6.1/tests/faults.py serve &        (wait for "serving")
//   bash artifacts/phase4.3/tests/run.sh artifacts/phase6.1/tests/recovery.mjs [toeic opic practice storage]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch } from '../../phase1.1/tests/silent.mjs';

const app = 'http://127.0.0.1:28010/';
const inject = async (what) => assert.equal((await fetch('http://127.0.0.1:21435/' + what)).status, 200);
const rows = fs.readFileSync('artifacts/phase5.1/evidence/final-after.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const clips = Object.fromEntries(['t09', 'o04'].map((id) => [id, rows.find((r) => r.id === id)]));
const sound = Object.fromEntries(
  Object.keys(clips).map((id) => [id, fs.readFileSync('artifacts/phase5.1/evidence/final/' + id + '.webm').toString('base64')]),
);
sound.ko = fs.readFileSync('.venv/p61-ko.webm').toString('base64');
let failed = 0;
const say = (ok, label, ...detail) => {
  failed += !ok;
  console.log(ok ? 'PASS' : 'FAIL', label, ...detail.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
};

async function learner(b) {
  const context = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const sent = [];
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' || url.port !== '28010') return route.abort();
    if (route.request().method() === 'POST') sent.push(url.pathname);
    return route.continue();
  });
  await context.addInitScript((sound) => {
    const start = MediaRecorder.prototype.start;
    let ctx, out;
    window.qa = { playing: 0 };
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (c.video) throw new DOMException('no camera in this check', 'NotAllowedError');
      ctx = new AudioContext();
      out = ctx.createMediaStreamDestination();
      return out.stream;
    };
    MediaRecorder.prototype.start = function (...args) {
      const name = localStorage.qaClip;
      if (ctx && name && !window.qa.playing)
        ctx.decodeAudioData(Uint8Array.from(atob(sound[name]), (ch) => ch.charCodeAt(0)).buffer).then((buffer) => {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(out);
          source.start(ctx.currentTime + 0.3);
          window.qa.playing = buffer.duration;
        });
      return start.apply(this, args);
    };
  }, sound);
  const p = await context.newPage();
  p.setDefaultTimeout(30000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(app + 'create-project.html?return=home', { waitUntil: 'networkidle' });
  await p.fill('#email', 'r-' + Date.now() + Math.random().toString(36).slice(2) + '@example.invalid');
  await p.fill('#password', 'check-only-pass');
  await p.click('#signup-btn');
  await p.click('#signup-submit');
  await p.waitForURL('**/home.html');
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  // Recordings and results as the browser stored them.
  const stored = (kind) =>
    p.evaluate(async (kind) => {
      const name = (await indexedDB.databases()).map((d) => d.name).find((n) => n.startsWith('speakup-' + kind + '-v1:'));
      if (!name) return [];
      const ask = (r) => new Promise((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))));
      const db = await ask(indexedDB.open(name));
      const out = [];
      for (const run of await ask(db.transaction('runs').objectStore('runs').getAll()))
        for (const [i, a] of (run.takes ?? run.answers).entries()) {
          const store = kind === 'toeic' ? 'audio' : 'clips';
          const blob = await ask(db.transaction(store).objectStore(store).get(a.id));
          const hash = blob && new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
          out.push({ id: a.id, question: a.question ?? run.questions[i].question_id, sha: hash && [...hash].map((x) => x.toString(16).padStart(2, '0')).join(''), text: a.result?.text ?? null, task: a.result?.task.status ?? null });
        }
      db.close();
      return out;
    }, kind);
  return { p, context, sent, errors, click, stored };
}

async function toeic(b) {
  const { p, context, sent, errors, click, stored } = await learner(b);
  const analyses = () => sent.filter((x) => x === '/api/english').length;
  await p.evaluate(() => localStorage.setItem('qaClip', 't09'));
  await p.goto(app + 'toeic.html?question=s5q5&timed=false');
  await p.waitForSelector('.strip');
  await click('녹음 시작');
  await p.waitForFunction(() => window.qa.playing > 0, null, { timeout: 60000 });
  await p.waitForTimeout((clips.t09.auto.metrics.seconds + 1) * 1000);
  await inject('stt/slow');
  await click('녹음 종료');
  await p.waitForFunction(() => document.body.innerText.includes('전사 및 분석 중'));
  await p.waitForTimeout(1500);
  await inject('web/kill');
  const again = p.getByRole('button', { name: '분석 계속', exact: true });
  await again.waitFor();
  let s = await stored('toeic');
  const first = s[0];
  say(s.length === 1 && first.sha && !first.text, 'toeic: service killed during analysis, recording kept, no result invented');
  say((await p.locator('#data').innerText()).includes('로컬 서버 연결을 확인하고'), 'toeic: cause and next step shown', (await p.locator('#data').innerText()).replace(/\s+/g, ' ').slice(0, 90));
  await again.click(); // still down
  await again.waitFor();
  s = await stored('toeic');
  say(s.length === 1 && s[0].sha === first.sha, 'toeic: retry while still down changes nothing');
  await inject('web/start');
  // Reload in the middle of the next analysis.
  await again.click();
  await p.waitForTimeout(1500);
  await p.reload();
  await p.waitForSelector('#controls, .controls');
  s = await stored('toeic');
  say(s.length === 1 && s[0].sha === first.sha, 'toeic: reload during analysis, still one recording');
  // Network loss, then an impatient retry.
  await inject('stt/ok');
  await again.waitFor();
  await context.setOffline(true);
  await again.click();
  await p.waitForTimeout(1500);
  await again.waitFor();
  s = await stored('toeic');
  say(s.length === 1 && s[0].sha === first.sha && !s[0].text, 'toeic: network lost, recording kept, retry offered');
  await context.setOffline(false);
  const before = analyses();
  await again.evaluate((x) => (x.click(), x.click(), x.click()));
  await p.waitForSelector('.review-flow .focus', { timeout: 60000 });
  say(analyses() - before === 1, 'toeic: three clicks on retry send one request', analyses() - before);
  s = await stored('toeic');
  say(s.length === 1 && s[0].sha === first.sha && s[0].question === 's5q5' && s[0].text?.length > 10 && s[0].task === 'checked',
    'toeic: after the failures one answer, same recording, result on the right question', s[0].text, s[0].task);
  // Database gone while the learner reopens the page.
  await inject('db/refuse');
  await p.goto(app + 'toeic.html#history');
  await p.waitForURL(/create-project/);
  await p.waitForLoadState('networkidle');
  errors.length = 0; // the page stops itself on purpose here
  const shown = (await p.evaluate(() => location.pathname + ' ' + document.body.innerText)).replace(/\s+/g, ' ').slice(0, 220);
  await inject('db/pass');
  await p.reload();
  await p.waitForURL((url) => url.pathname.endsWith('toeic.html'));
  say(true, 'toeic: database back, reloading the notice returns to the exam page without a new login');
  await p.goto(app + 'toeic.html#history');
  await p.waitForSelector('.entry');
  say(shown.includes('로그아웃된 것이 아닙니다'), 'toeic: database down is not presented as a sign-out', shown);
  say((await p.locator('.entry').count()) === 1, 'toeic: database back, still signed in, record listed');
  say(errors.length === 0, 'toeic: no page errors', errors);
  await context.close();
}

async function opic(b) {
  const { p, context, errors, click, stored } = await learner(b);
  const question = await p.evaluate(async () => (await (await fetch('/api/opic')).json()).find((q) => q.question_id === 'op-park-03'));
  await p.evaluate(() => localStorage.setItem('qaClip', 'o04'));
  await p.goto(app + 'english.html?exam=opic');
  await p.waitForSelector('#interview .choices');
  await p.locator('.choices .option', { hasText: question.topic }).first().click();
  await p.locator('.choices .option', { hasText: question.subtopic }).first().click();
  await p.waitForSelector('body[data-state=ready]');
  await click('답변 녹음 시작');
  await p.waitForFunction(() => window.qa.playing > 0);
  await p.waitForTimeout((clips.o04.auto.metrics.seconds + 1) * 1000);
  await click('녹음 종료');
  await p.waitForSelector('#answer');
  const first = (await stored('opic'))[0];
  say(!!first.sha && !first.text, 'opic: recording stored before any analysis');
  const start = () => p.getByRole('button', { name: /^저장 답변 분석/ });
  await inject('stt/oom');
  await start().click();
  await p.getByText('분석 일부 또는 전체 실패').first().waitFor();
  let s = await stored('opic');
  say(s.length === 1 && s[0].sha === first.sha && !s[0].text, 'opic: speech recognition out of memory, recording kept, retry offered', await start().innerText());
  await inject('stt/ok');
  await inject('ollama/drop');
  await start().click();
  await p.waitForFunction(() => document.body.innerText.includes('원래 전사와 음성 측정'), null, { timeout: 60000 });
  s = await stored('opic');
  say(s[0].task === 'failed' && s[0].text?.length > 20 && s[0].sha === first.sha, 'opic: Ollama disconnected, transcript and measurements saved, task marked failed', s[0].text);
  const kept = s[0].text;
  say((await p.locator('body').innerText()).includes('분석을 마치지 못했습니다') || (await p.locator('body').innerText()).includes('전사부터 확인'), 'opic: failure shown on the result screen');
  await p.reload();
  await p.waitForLoadState('networkidle');
  s = await stored('opic');
  say(s[0].text === kept && s.length === 1, 'opic: transcript restored after a reload');
  await inject('ollama/pass');
  await p.goto(app + 'english.html?exam=opic&records');
  await p.waitForSelector('#interview .line');
  await p.locator('#interview a, #interview button').filter({ hasText: question.subtopic }).first().click().catch(() => {});
  if (!(await start().count())) await p.locator('#interview .line a').first().click();
  await start().click();
  await p.waitForFunction(() => !document.body.innerText.includes('분석을 마치지 못했습니다') && document.body.innerText.includes('분석 근거'), null, { timeout: 60000 });
  s = await stored('opic');
  say(s.length === 1 && s[0].task === 'complete' && s[0].sha === first.sha && s[0].question === 'op-park-03', 'opic: retry from the records page completes the same answer', s[0].task);
  say(errors.length === 0, 'opic: no page errors', errors);
  await context.close();
}

async function practice(b) {
  for (const when of ['before the transcript', 'while the coach report is running']) {
    const { p, context, errors } = await learner(b);
    await p.evaluate(() => localStorage.setItem('qaClip', 'ko'));
    await p.goto(app + 'practice.html?project=동네%20공원&goal=말%20속도,침묵%20구간&input=voice');
    await p.click('button[data-mode=voice]:enabled');
    await p.waitForSelector('#btn-start:enabled', { timeout: 60000 });
    await p.click('#btn-start');
    await p.waitForSelector('#btn-stop:enabled');
    await p.waitForTimeout(14000);
    if (when.startsWith('before')) await inject('stt/oom');
    else await inject('ollama/slow');
    await p.click('#btn-stop');
    await p.waitForURL(/loading.html/);
    if (when.startsWith('before')) {
      await p.getByRole('button', { name: '다시 시도' }).waitFor({ timeout: 60000 });
      say(true, 'practice: speech recognition failed, screen offers a retry');
      await inject('stt/ok');
      await inject('agg');
    } else {
      await p.waitForFunction(() => document.body.innerText.includes('AI 종합 평가 중'), null, { timeout: 60000 });
      await p.waitForTimeout(1000);
      await inject('ollama/pass');
      await inject('agg');
      await p.reload();
    }
    const outcome = async () =>
      Promise.race([
        p.waitForSelector('#replay', { timeout: 160000 }).then(() => 'report'),
        p.waitForTimeout(when.startsWith('before') ? 500 : 0).then(() => p.getByRole('button', { name: '다시 시도' }).waitFor({ timeout: 160000 })).then(() => 'stopped'),
      ]);
    let result = when.startsWith('before') ? 'stopped' : await outcome();
    const tries = [];
    for (let i = 0; i < 2 && result === 'stopped'; i++) {
      tries.push((await p.locator('.loading-note').innerText()).replace(/\s+/g, ' '));
      await Promise.all([p.waitForNavigation(), p.getByRole('button', { name: '다시 시도' }).click()]);
      result = await outcome();
    }
    const session = result === 'report' && (await p.evaluate(async () => {
      const me = (await (await fetch('/api/sessions')).json()).sessions;
      return { saved: me.length, status: me[0]?.status, ai: me[0]?.last_report?.ai_status, overall: me[0]?.last_report?.accuracy_overall };
    }));
    say(result === 'report' && session.saved === 1 && session.ai === 'complete', 'practice: services restarted ' + when + ', the take still reaches its report', { result, session, tries });
    say(errors.length === 0, 'practice: no page errors', errors);
    await context.close();
  }
}

async function storage(b) {
  const { p, context, click, stored } = await learner(b);
  await p.evaluate(() => localStorage.setItem('qaClip', 'o04'));
  await p.goto(app + 'english.html?exam=opic');
  await p.waitForSelector('#interview .choices');
  await p.locator('.choices .option').first().click();
  await p.locator('.choices .option').first().click();
  await p.waitForSelector('body[data-state=ready]');
  await click('답변 녹음 시작');
  await p.waitForFunction(() => window.qa.playing > 0);
  await p.waitForTimeout(3000);
  // Headless Chrome does not enforce a tiny quota reliably, so the browser's own error is raised.
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.qaRestore = () => (IDBObjectStore.prototype.put = put);
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('test quota', 'QuotaExceededError');
    };
  });
  await click('녹음 종료');
  await p.waitForTimeout(4000);
  const text = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const blocked = text.includes('저장하지 못했습니다');
  await p.evaluate(() => window.qaRestore());
  if (blocked) await click('저장 재시도');
  await p.waitForSelector('#answer');
  const s = await stored('opic');
  say(blocked && s.length === 1 && !!s[0].sha, 'storage: browser storage full, recording stays on screen and is saved by the retry', blocked ? text.match(/저장하지 못했습니다.{0,40}/)[0] : text.slice(0, 160));
  await context.close();
}

const b = await launch();
const all = { toeic, opic, practice, storage };
try {
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(all)) {
    try {
      await all[name](b);
    } catch (e) {
      say(false, name + ': stopped', String(e).slice(0, 400));
    } finally {
      for (const x of ['stt/ok', 'ollama/pass', 'db/pass']) await inject(x);
    }
  }
} finally {
  await b.close();
}
console.log('RESULT', failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
