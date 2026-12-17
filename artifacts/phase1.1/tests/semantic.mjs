import { launch } from './silent.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const question = process.cwd() + '/.venv/qa-question.wav';
execFileSync('.venv/bin/ffmpeg', [
  '-v',
  'error',
  '-y',
  '-ss',
  '15.3',
  '-i',
  'artifacts/baseline-verification/evidence/K.wav',
  '-af',
  'apad=whole_dur=3.6',
  question,
]);
const b = await launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-file-for-fake-audio-capture=' + question,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--enable-unsafe-swiftshader',
  ],
});
const base = 'http://127.0.0.1:15175/';
try {
  for (const mode of process.argv.slice(2).length ? process.argv.slice(2) : ['empty', 'fast', 'slow', 'steady']) {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    try {
      p.setDefaultTimeout(40000);
      await p.route('https://**/*', (r) => {
        const name = r.request().url().split('/').pop();
        if (name.endsWith('.task') || name.startsWith('vision_wasm_'))
          return r.fulfill({
            path:
              (name.endsWith('.task') ? '.venv/' : 'apps/web/node_modules/@mediapipe/tasks-vision/wasm/') + name,
            headers: { 'Access-Control-Allow-Origin': '*' },
          });
        return r.abort();
      });
      console.log('BEGIN', mode);
      await p.goto(base + 'create-project.html', { waitUntil: 'networkidle' });
      await p.evaluate(async () =>
        (await import('/src/app-api.ts')).signupUser(
          crypto.randomUUID() + '@example.test',
          crypto.randomUUID(),
          'Semantic QA',
        ),
      );
      await p.addInitScript(() => {
        window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
        window.tts = window.qaSpeech;
      });
      await p.goto(base + 'practice.html?project=교통');
      await p.waitForSelector('#btn-start:enabled');
      await p.click('#agent-voice-toggle');
      let n = 0;
      const measured = [];
      const voice = mode === 'steady' || mode === 'empty';
      const count = mode === 'empty' ? 0 : 2;
      // Substitute only the recorded audio bytes with fixed clips. Whisper runs on every request.
      await p.route('**/transcribe', async (r) => {
        const i = n++;
        if (i >= count + Number(voice)) return r.abort();
        const path = i === count ? question : '.venv/' + mode + i + '.wav';
        const response = await p.request.post(base + 'transcribe', {
          multipart: {
            language: 'ko',
            audio: {
              name: 'sample.wav',
              mimeType: 'audio/wav',
              buffer: (await import('node:fs')).readFileSync(path),
            },
          },
        });
        const data = await response.json();
        console.log('STT', mode, data.full_text, data.duration_s);
        if (i < count) measured.push(data);
        else assert.match(data.full_text, /속도.*[?？]$/);
        return r.fulfill({ response });
      });
      await p.route('**/api/coach/agent-feedback', (r) =>
        r.request().postDataJSON().payload.manual
          ? r.continue()
          : r.fulfill({ status: 429, json: { detail: 'automatic coaching isolated in QA' } }),
      );
      const query = '제 발표 속도는 어떤가요?';
      const waitManual = () =>
        p.waitForRequest((r) => r.url().endsWith('/api/coach/agent-feedback') && r.postDataJSON().payload.manual, {
          timeout: 80000,
        });
      const first = voice ? waitManual() : null;
      await p.click('#btn-start');
      if (!voice)
        await p.waitForFunction(() => document.querySelectorAll('.agent-bubble.is-user').length >= 2, null, {
          timeout: 60000,
        });
      const spoken = first ? await first : null;
      await p.click('#btn-pause');
      const words = measured.reduce((n, s) => n + s.full_text.trim().split(/\s+/).length, 0);
      const seconds = measured.reduce((n, s) => n + s.duration_s, 0);
      const expected = seconds ? Math.round((words * 600) / seconds) / 10 : null;
      const band = { fast: '빠름', slow: '느림', steady: '권장 범위', empty: '자료 부족' }[mode];
      let prior;
      async function verify(q, req, follow = false) {
        if (!req) {
          const pending = waitManual();
          await p.fill('#agent-chat-input', q);
          await p.press('#agent-chat-input', 'Enter');
          req = await pending;
        }
        const body = req.postDataJSON();
        const source = body.payload.source || 'text';
        if (source === 'speech') assert.equal(body.payload.segment, q);
        assert.equal(body.context.speech_windows.length, count);
        if (follow) assert.equal(body.context.previous_answer, prior);
        const r = await req.response();
        assert.ok(r && r.ok(), String(r?.status()));
        const { message, evidence } = await r.json();
        console.log('ANSWER', JSON.stringify({ mode, source, q, evidence, message }));
        assert.equal(evidence.intent, 'pace');
        assert.equal(evidence.follow_up, follow);
        assert.equal(evidence.band, band);
        assert.equal(evidence.words, words);
        assert.equal(evidence.seconds, seconds);
        assert.equal(evidence.wpm, expected);
        assert.ok(message && message !== q && (!follow || message !== prior));
        if (expected === null) assert.match(message, /충족하지 못/);
        else assert.ok(message.includes('분당 ' + expected + '어절'));
        assert.match(
          message,
          {
            fast: follow ? /\/|예시|예를/ : /끊|천천히|쉬|멈|늦/,
            slow: /줄|이어|연결|짧|속도를 높/,
            steady: /유지|그대로|지키|일정/,
            empty: /말해|녹음|들려|읽|발표/,
          }[mode],
        );
        await p.waitForFunction(
          (t) => [...document.querySelectorAll('.agent-bubble.is-agent p')].some((n) => n.innerText === t),
          message,
          { timeout: 6000 },
        );
        const tts = await p.evaluate(() => window.tts.at(-1));
        assert.equal(tts.lang, 'ko-KR');
        assert.equal(tts.text, message);
        console.log('UI exact match, intercepted TTS arguments only', mode, source, tts.lang);
        prior = message;
      }
      await verify(query, spoken);
      if (mode === 'steady') await verify(query, null);
      if (mode === 'fast') await verify('그럼 방금 조언을 구체적인 예시로 보여 주세요.', null, true);
      console.log('PASS', mode);
    } catch (e) {
      console.log('FAIL', mode, e);
      process.exitCode = 1;
    } finally {
      await ctx.close();
    }
  }
} finally {
  await b.close();
}
