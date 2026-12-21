// One long learning session in one browser tab, through the real screens and the real local models.
// Virtual microphone (synthetic speech), muted output, throwaway account and database.
//
//   bash artifacts/phase4.3/tests/run.sh artifacts/phase6.1/tests/session.mjs [minutes=66] [idle minutes=12]
//
// The time printed at the end is wall-clock time. Nothing is accelerated: recordings are spoken at
// normal speed, and the idle period is really waited for.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { launch } from '../../phase1.1/tests/silent.mjs';

const total = Number(process.argv[2] || 66) * 60e3;
const idle = Number(process.argv[3] || 12) * 60e3;
const app = 'http://127.0.0.1:28000/';
const state = '.venv/phase6-check/run/';
const env = { ...process.env, SPEAKUP_OLLAMA: 'http://127.0.0.1:21434' };
const sh = (...args) => execFileSync('bash', ['artifacts/phase6/run/speakup.sh', ...args], { encoding: 'utf8', env });
const proxy = spawn('.venv/bin/python', ['artifacts/phase6.1/tests/ollama_proxy.py', '21434'], { stdio: 'ignore' });
const ollama = async (x) => (await fetch('http://127.0.0.1:21434/__fault?set=' + x)).json();
const rows = fs.readFileSync('artifacts/phase5.1/evidence/final-after.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const clips = Object.fromEntries(['t09', 't20', 'o04', 'o23'].map((id) => [id, rows.find((r) => r.id === id)]));
const sound = Object.fromEntries(Object.keys(clips).map((id) => [id, fs.readFileSync('artifacts/phase5.1/evidence/final/' + id + '.webm').toString('base64')]));
sound.ko = fs.readFileSync('.venv/p61-ko.webm').toString('base64');
const began = Date.now();
const minute = () => +((Date.now() - began) / 60e3).toFixed(1);
const did = { toeic: 0, retake: 0, opic: 0, practice: 0, failure: 0, history: 0, replay: 0, idle_minutes: 0, restart: 0 };
const wait = { toeic: [], opic: [], practice: [] };
const errors = [];
const problems = [];
const requests = {};
const samples = [];

function processes() {
  const out = {};
  for (const name of ['web', 'agg', 'coach']) {
    const pid = fs.readFileSync(state + name + '.pid', 'utf8').split('\n')[0];
    const rss = Number(execFileSync('ps', ['-o', 'rss=', '-p', pid], { encoding: 'utf8' })) / 1024;
    const threads = execFileSync('ps', ['-M', '-p', pid], { encoding: 'utf8' }).trim().split('\n').length - 1;
    let files = 0;
    try {
      files = execFileSync('lsof', ['-p', pid], { encoding: 'utf8' }).trim().split('\n').length;
    } catch {}
    // RSS leaves out pages macOS has compressed; the footprint counts them, so growth shows there.
    const size = execFileSync('footprint', ['-p', pid], { encoding: 'utf8' }).match(/Footprint: ([\d.]+) (KB|MB|GB)/);
    const footprint = Math.round(size[1] * { KB: 1 / 1024, MB: 1, GB: 1024 }[size[2]]);
    out[name] = { mib: Math.round(rss), footprint, threads, files };
  }
  return out;
}

await new Promise((r) => setTimeout(r, 1000));
sh('start', 'check', 'host');
const b = await launch();
try {
  const context = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' || url.port !== '28000') return route.abort();
    if (route.request().method() === 'POST') requests[url.pathname] = (requests[url.pathname] || 0) + 1;
    return route.continue();
  });
  await context.addInitScript((sound) => {
    const start = MediaRecorder.prototype.start;
    let ctx, out;
    window.qa = { playing: 0, tracks: [] };
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (c.video) throw new DOMException('no camera in this check', 'NotAllowedError');
      void ctx?.close();
      ctx = new AudioContext();
      out = ctx.createMediaStreamDestination();
      window.qa.tracks.push(...out.stream.getTracks());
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
  p.setDefaultTimeout(90000);
  p.on('pageerror', (e) => errors.push(minute() + ' ' + e.message));
  p.on('response', (r) => r.status() >= 400 && errors.push(minute() + ' HTTP ' + r.status() + ' ' + new URL(r.url()).pathname));
  p.on('dialog', (d) => d.accept());
  const cdp = await context.newCDPSession(p);
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const use = (id) => p.evaluate((id) => ((window.qa.playing = 0), localStorage.setItem('qaClip', id)), id);
  const speak = async (id) => {
    await p.waitForFunction(() => window.qa.playing > 0);
    await p.waitForTimeout((clips[id].auto.metrics.seconds + 1.2) * 1000);
  };
  const released = async (where) => {
    const live = await p.evaluate(() => window.qa.tracks.filter((t) => t.readyState === 'live').length);
    if (live) problems.push(minute() + ' ' + where + ': ' + live + ' microphone tracks still open');
  };
  const play = async () => {
    const a = p.locator('audio').first();
    if (!(await a.count())) return problems.push(minute() + ' no recording to replay');
    const ok = await a.evaluate(async (el) => {
      await el.play();
      await new Promise((r) => setTimeout(r, 700));
      const moved = el.currentTime > 0;
      el.pause();
      return moved;
    });
    if (ok) did.replay++;
    else problems.push(minute() + ' replay did not move');
  };
  const sample = async (label) => {
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize / 2 ** 20;
    const dom = await cdp.send('Memory.getDOMCounters');
    const store = await p.evaluate(async () => (await navigator.storage.estimate()).usage / 2 ** 20);
    const temp = fs.existsSync(state + 'tmp') ? fs.readdirSync(state + 'tmp').filter((x) => x.startsWith('tmp')).length : 0;
    const line = { min: minute(), at: label, ...processes(), heap_mib: +heap.toFixed(1), nodes: dom.nodes, listeners: dom.jsEventListeners, stored_mib: +store.toFixed(2), temp_folders: temp, done: { ...did } };
    samples.push(line);
    console.log(JSON.stringify(line));
  };

  await p.goto(app + 'create-project.html?return=home', { waitUntil: 'networkidle' });
  await p.fill('#email', 'long-' + Date.now() + '@example.invalid');
  await p.fill('#password', 'check-only-pass');
  await p.click('#signup-btn');
  await p.click('#signup-submit');
  await p.waitForURL('**/home.html');
  // The sign-in page asks who is signed in; before the account exists the right answer is one 401.
  const signedOut = errors.splice(0);
  assert(signedOut.length === 1 && signedOut[0].endsWith('HTTP 401 /api/auth/me'), signedOut.join());
  const question = await p.evaluate(async () => (await (await fetch('/api/opic')).json()).find((q) => q.question_id === 'op-park-03'));

  const toeic = async () => {
    await p.goto(app + 'toeic.html?question=s5q5&timed=false');
    await p.waitForSelector('.strip');
    for (const [n, id] of ['t09', 't20', 't09'].entries()) {
      await use(id);
      await click(n ? '다시 연습' : '녹음 시작');
      await p.waitForSelector('body[data-state=answer]');
      await speak(id);
      await click('녹음 종료');
      const t = Date.now();
      await p.waitForSelector('.review-flow .focus', { timeout: 120000 });
      wait.toeic.push((Date.now() - t) / 1000);
      did[n ? 'retake' : 'toeic']++;
    }
    await released('toeic');
    await play();
  };
  const opic = async (broken) => {
    const id = did.opic % 2 ? 'o23' : 'o04';
    await p.goto(app + 'english.html?exam=opic');
    await p.waitForSelector('#interview .choices');
    await use(id);
    await p.locator('.choices .option', { hasText: question.topic }).first().click();
    await p.locator('.choices .option', { hasText: question.subtopic }).first().click();
    await p.waitForSelector('body[data-state=ready]');
    await click('답변 녹음 시작');
    await speak(id);
    await click('녹음 종료');
    await p.waitForSelector('#answer');
    const start = p.getByRole('button', { name: /^저장 답변 분석/ });
    if (broken) {
      await ollama('drop');
      await start.click();
      await p.getByText('원래 전사와 음성 측정').waitFor();
      await ollama('pass');
      did.failure++;
    }
    const t = Date.now();
    await start.click();
    await p.getByText('분석 근거 · 과제별 인용').waitFor();
    if (!broken) wait.opic.push((Date.now() - t) / 1000);
    await p.waitForFunction(() => !document.body.innerText.includes('분석을 마치지 못했습니다'));
    did.opic++;
    await released('opic');
    await play();
  };
  const practice = async () => {
    await p.goto(app + 'practice.html?project=동네%20공원&goal=말%20속도,침묵%20구간');
    await use('ko');
    await p.click('button[data-mode=voice]:enabled');
    await p.click('#btn-start:enabled');
    await p.waitForSelector('#btn-stop:enabled');
    await p.waitForTimeout(16000);
    await p.click('#btn-stop');
    const t = Date.now();
    await p.waitForSelector('#replay', { timeout: 200000 });
    wait.practice.push((Date.now() - t) / 1000);
    did.practice++;
  };
  const records = async () => {
    await p.goto(app + 'toeic.html#history');
    await p.reload();
    await p.waitForSelector('.entry');
    await p.goto(app + 'english.html?exam=opic&records');
    await p.waitForSelector('#interview .line');
    await p.goto(app + 'dashboard.html');
    await p.waitForLoadState('networkidle');
    assert.equal(await p.evaluate(async () => (await fetch('/api/auth/me')).status), 200, 'signed in');
    did.history++;
  };

  await sample('start');
  let rested = !idle,
    restarted = false;
  for (let n = 1; Date.now() - began < total; n++) {
    try {
      await toeic();
      await opic(n % 4 === 0);
      if (n % 3 === 1) await practice();
      await records();
    } catch (e) {
      problems.push(minute() + ' ' + String(e).slice(0, 200));
      await ollama('pass');
    }
    await sample('cycle ' + n);
    if (!rested && Date.now() - began > total * 0.4) {
      rested = true;
      await p.waitForTimeout(idle);
      did.idle_minutes = idle / 60e3;
      await sample('after idle');
    }
    if (!restarted && Date.now() - began > total * 0.75) {
      restarted = true;
      sh('restart', 'check');
      did.restart++;
      await sample('after restart');
    }
  }
  const stat = (v) => ({ n: v.length, first5: +(v.slice(0, 5).reduce((a, x) => a + x, 0) / Math.min(5, v.length)).toFixed(2), last5: +(v.slice(-5).reduce((a, x) => a + x, 0) / Math.min(5, v.length)).toFixed(2), max: +Math.max(...v).toFixed(2) });
  // One request per analysis: every TOEIC take, every OPIc answer, plus one extra for each injected failure.
  const expected = did.toeic + did.retake + did.opic + did.failure;
  console.log(JSON.stringify({ minutes: minute(), done: did, wait_seconds: Object.fromEntries(Object.entries(wait).map(([k, v]) => [k, stat(v)])), requests, expected_analyses: expected, duplicate_analyses: (requests['/api/english'] || 0) - expected, errors, problems }, null, 1));
  console.log('RESULT', problems.length || errors.length || requests['/api/english'] !== expected ? 'look at errors, problems and request counts' : 'no error');
} finally {
  await b.close();
  sh('stop', 'check');
  proxy.kill();
}
