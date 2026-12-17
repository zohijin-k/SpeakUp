import { execFileSync } from 'node:child_process';
import { launch } from './silent.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const out = '.venv/';
const b = await launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + process.cwd() + '/artifacts/baseline-verification/evidence/K.wav',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
console.log('Chrome', b.version());
async function run(i) {
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const base = 'http://127.0.0.1:' + (i % 2 ? '15175' : '18001');
  const goto = (path) => p.goto(base + '/' + path, { waitUntil: 'domcontentloaded' }),
    click = (s) => p.click(s),
    wait = (t) => p.waitForTimeout(t);
  p.setDefaultTimeout(20000);
  let uploads = 0,
    frames = 0,
    ws = 0,
    fallback = 0;
  p.on('pageerror', (e) => console.log('ERROR', e.message));
  p.on('websocket', (s) => {
    if (s.url().includes('/ws/signals')) {
      ws++;
      s.on('framesent', () => frames++);
    }
  });
  p.on('response', async (r) => {
    try {
      const path = new URL(r.url()).pathname;
      if (
        [
          '/transcribe',
          '/session/start',
          '/session/end',
          '/analyze',
          '/api/coach/agent-feedback',
          '/convert/mp4',
        ].includes(path) ||
        r.status() >= 400
      )
        console.log(i, path, r.status());
      if (path === '/transcribe' && (await r.json()).full_text) fallback++;
      if (path === '/api/coach/agent-feedback') console.log('agent', await r.text());
    } catch {}
  });
  p.on('request', (r) => {
    if (r.url().endsWith('/analyze') && r.postDataBuffer()?.includes('filename=')) uploads++;
  });
  await p.route('https://**/*', (r) => {
    const name = r.request().url().split('/').pop();
    if (name.endsWith('.task') || name.startsWith('vision_wasm_') || name === 'chart.umd.min.js')
      return r.fulfill({
        path:
          (name.endsWith('.task') || name.startsWith('chart')
            ? '.venv/'
            : 'apps/web/node_modules/@mediapipe/tasks-vision/wasm/') + name,
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    return r.abort();
  });
  await p.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    window.rec = [];
    window.MediaRecorder = class extends MediaRecorder {
      constructor(...a) {
        super(...a);
        window.rec.push(this);
      }
    };
    window.sockets = [];
    window.WebSocket = class extends WebSocket {
      constructor(...a) {
        super(...a);
        window.sockets.push(this);
      }
    };
  });
  const password = crypto.randomUUID();
  const email = 'phase' + Date.now() + '@example.test';
  const auth = async (action, email) => {
    await p.waitForSelector('#' + action + '-btn:enabled');
    await p.waitForLoadState('networkidle');
    await p.fill('#email', email);
    await p.fill('#password', password);
    await click('#' + action + '-btn');
    await p.waitForSelector('#project-name');
  };
  const logout = async () => {
    await click('#logout-btn');
    await p.waitForSelector('#login-btn');
  };
  try {
    await goto('create-project.html');
    await auth('signup', email);
    await logout();
    await auth('login', email);
    const title = '대중교통 발표 ' + i;
    await p.fill('#project-name', title);
    await click('#start-session');
    for (const j of [0, 2, 3]) await p.locator('.chip').nth(j).click();
    await click('#start-session');
    await p.waitForURL(/practice.html/, { waitUntil: 'domcontentloaded' });
    const sid = new URL(p.url()).searchParams.get('sessionId');
    await p.waitForFunction(() => !document.querySelector('#btn-start').disabled);
    if (i === 1) {
      await p.fill('#agent-chat-input', '발표를 어떻게 시작하면 좋을까요?');
      await p.press('#agent-chat-input', 'Enter');
      await p.waitForFunction(() => document.querySelectorAll('.agent-bubble.is-agent').length >= 2, null, {
        timeout: 110000,
      });
      console.log('manual', await p.innerText('#agent-chat-feed'));
    }
    await click('#btn-start');
    await p.waitForSelector('#btn-stop:enabled');
    await wait(5500);
    await click('#btn-pause');
    const timer = () => p.innerText('.timer');
    const paused = await timer();
    await wait(1100);
    assert.equal(await timer(), paused);
    assert.deepEqual(await p.evaluate(() => rec.slice(0, 2).map((r) => r.state)), ['paused', 'paused']);
    if (i === 1) await p.evaluate(() => sockets.filter((s) => s.url.includes('/ws/')).forEach((s) => s.close()));
    await click('#btn-pause');
    await wait(9100);
    assert.notEqual(await timer(), paused);
    console.log('record', paused, await timer(), { ws, frames, fallback });
    assert.ok(ws >= (i === 1 ? 2 : 1) && frames > 0);
    await click('#btn-stop');
    await p.waitForURL(/loading.html/, { waitUntil: 'domcontentloaded' });
    if (i === 1) {
      await p.waitForRequest((r) => r.url().endsWith('/session/end') && !r.postDataJSON().prepare, {
        timeout: 120000,
      });
      await wait(500);
      console.log('reload during AI');
      await p.reload();
    }
    await p.waitForFunction(
      () => location.pathname.endsWith('report.html') || document.body.innerText.includes('마무리하지 못'),
      null,
      { timeout: 290000 },
    );
    await p.waitForSelector('#replay');
    console.log('report', await p.innerText('#ai-summary'), { uploads });
    const read = () =>
      p.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem('speakup-completed-sessions:' + localStorage.getItem('speakup-active-user')),
          )[0],
      );
    const item = await read();
    assert.ok(item.mediaId && item.avatarMediaId && item.report.subtitle_segments.length);
    const choices = item.report.recommendations;
    assert.ok(choices.length && item.report.overall_summary.length >= 24);
    assert.equal((await p.locator('#ai-summary').innerText()).includes(choices[0].observation), true);
    assert.ok(
      choices.every(
        (c) => c.source && Number.isFinite(c.value) && c.unit && c.observation && c.suggestion && c.interpretation,
      ),
    );
    assert.equal(await p.locator('[data-evidence]').count(), choices.length);
    console.log('evidence', i, JSON.stringify(choices));
    assert.equal(uploads, 1);
    assert.ok(fallback > 0);
    assert.equal(item.stages.ai.status, 'complete');
    assert.equal(Object.values(item.stages).filter((s) => s.status === 'complete').length, 7);
    const remote = (await (await p.request.get(base + '/api/sessions')).json()).sessions[0];
    assert.equal(remote.status, 'completed');
    assert.equal(remote.last_report.overall_summary, item.report.overall_summary);
    assert.deepEqual(remote.last_report.recommendations, choices);
    for (const [index, c] of choices.entries()) {
      const card = await p.locator('[data-evidence]').nth(index).innerText();
      for (const field of ['observation', 'interpretation', 'suggestion'])
        assert.ok(card.includes(c[field]), card);
      const agg = item.events.find((e) => e.kind === 'aggregate');
      const event = c.source.match(/^events\[(\d+)\]/);
      if (event) assert.equal(c.value, item.events[+event[1]].metrics[c.source.split('.').at(-1)]);
      if (c.unit === 'wpm') {
        assert.equal(c.value, agg.metrics.avg_wpm);
        assert.ok(c.id.startsWith(c.value < 110 ? 'pace_slow.' : c.value > 170 ? 'pace_fast.' : 'pace_range.'));
      }
    }
    await p.reload();
    await p.waitForSelector('#replay');
    assert.equal((await read()).attempt, item.attempt);
    for (const kind of ['original', 'avatar']) {
      if (kind === 'avatar') {
        await click('#avatar-toggle-link');
        await wait(500);
      }
      await click('#replay');
      await click('#modal-play');
      await p.waitForFunction(() => document.querySelector('#modal-video').currentTime > 0.15);
      await click('[data-close-modal]');
    }
    const download = p.waitForEvent('download');
    await click('#download-mp4-link');
    const mp4 = fs.readFileSync(await (await download).path());
    assert.equal(mp4.toString('ascii', 4, 8), 'ftyp');
    assert.equal(await p.locator('.coaching-summary-item:visible').count(), choices.length);
    const pdf = await p.pdf({ format: 'A4', printBackground: true });
    assert.equal(pdf.toString('ascii', 0, 4), '%PDF');
    const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8' });
    assert.doesNotMatch(text, /분석 중/);
    assert.match(text, /AI가 선택한 연습/);
    console.log('PASS printed evidence, no hidden cards', i, choices.length);
    await p.evaluate(() => window.addEventListener('beforeprint', () => (window.printed = true)));
    await click('#print-link');
    await p.waitForFunction(() => window.printed);
    await wait(800);
    if (i === 1) {
      fs.writeFileSync(out + 'report.pdf', pdf);
      fs.writeFileSync(out + 'replay.mp4', mp4);
    }
    await goto('dashboard.html');
    await p.waitForSelector('#recent-sessions a');
    await p.reload();
    await p.waitForSelector('#recent-sessions a');
    assert.ok((await p.innerText('#recent-sessions')).includes(title));
    await click('#recent-sessions a');
    await p.waitForSelector('#replay');
    if (i === 1) {
      await goto('create-project.html');
      await logout();
      await auth('signup', 'b' + email);
      await goto('dashboard.html');
      await wait(1000);
      assert.ok(!(await p.innerText('body')).includes(title));
      assert.equal(
        await p.evaluate(async (id) => (await import('/src/session-store.ts')).loadPendingMedia(id), item.mediaId),
        null,
      );
      console.log('B dashboard and media isolated');
    }
    console.log(
      'PASS',
      i,
      JSON.stringify({
        stages: item.stages,
        uploads,
        frames,
        ws,
        fallback,
        mp4: mp4.length,
        pdf: pdf.length,
        segments: item.report.subtitle_segments.length,
        events: item.events.length,
        score: item.report.accuracy_overall,
      }),
    );
  } catch (e) {
    console.log('FAIL', i, p.url(), (await p.innerText('body')).slice(-550), e);
    throw e;
  } finally {
    await p.close();
  }
}
try {
  for (let i = +(process.argv[2] || 1); i <= +(process.argv[3] || 5); i++) {
    try {
      await run(i);
    } catch {
      process.exitCode = 1;
    }
  }
} finally {
  await b.close();
}
