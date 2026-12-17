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
  const p = await (await b.newContext()).newPage();
  p.setDefaultTimeout(40000);
  await p.route('https://**/*', (r) => {
    const name = r.request().url().split('/').pop();
    if (name.endsWith('.task') || name.startsWith('vision_wasm_'))
      return r.fulfill({
        path: (name.endsWith('.task') ? '.venv/' : 'apps/web/node_modules/@mediapipe/tasks-vision/wasm/') + name,
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    return r.abort();
  });
  await p.goto(base + 'create-project.html');
  await p.evaluate(async () => {
    const api = await import('/src/app-api.ts');
    await api.signupUser(crypto.randomUUID() + '@example.test', crypto.randomUUID(), 'cases');
  });
  await p.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
  });
  await p.goto(base + 'practice.html?project=voice');
  await p.waitForSelector('#btn-start:enabled');
  const clips = [];
  p.on('response', async (r) => {
    if (r.url().endsWith('/transcribe') && r.ok()) {
      const text = (await r.json()).full_text;
      console.log('Whisper', text);
      clips.push(text);
    }
  });
  const questionSent = p.waitForRequest(
    (r) => r.url().endsWith('/api/coach/agent-feedback') && r.postDataJSON().payload.source === 'speech',
    { timeout: 45000 },
  );
  await p.click('#btn-start');
  const req = await questionSent;
  const payload = req.postDataJSON().payload;
  console.log('question', payload);
  await p.click('#btn-pause');
  assert.equal(payload.manual, true);
  assert.ok(clips.includes(payload.segment));
  assert.match(payload.segment, /속도.*[?？]$/);
  const response = await req.response();
  assert.equal(response.status(), 200);
  const message = (await response.json()).message;
  assert.notEqual(message, payload.segment);
  assert.ok(message.length > 12);
  await p.waitForFunction(
    (t) => Array.from(document.querySelectorAll('.agent-bubble.is-agent')).some((el) => el.innerText.includes(t)),
    message,
  );
  console.log(
    'PASS Chrome microphone -> fallback transcription -> manual speech question -> local Agent UI',
    message,
  );
} finally {
  await b.close();
}
