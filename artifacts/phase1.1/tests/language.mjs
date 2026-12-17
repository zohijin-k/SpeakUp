import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch } from './silent.mjs';
const b = await launch({ channel: 'chrome', headless: true });
try {
  const p = await b.newPage();
  await p.route('https://**/*', (r) => r.abort());
  await p.goto('http://127.0.0.1:15175/create-project.html', { waitUntil: 'networkidle' });
  const language = await p.evaluate(async (wav) => {
    const api = await import('/src/app-api.ts');
    const user = await api.signupUser(crypto.randomUUID() + '@example.test', crypto.randomUUID(), 'language');
    const session = await api.saveRemoteSession({
      user_id: user.id,
      title: 'language',
      scenario: 'presentation',
      focus_goals: [],
    });
    const { uploadForAnalysis } = await import('/src/audio-upload.ts');
    const file = new Blob([Uint8Array.from(atob(wav), (c) => c.charCodeAt(0))], { type: 'audio/wav' });
    const output = [];
    for (const lang of ['en', 'ko']) {
      const data = await uploadForAnalysis(file, session.id, 'A.wav', lang, crypto.randomUUID());
      output.push([lang, data.language, data.stt_segments.length, data.full_transcript]);
    }
    return output;
  }, fs.readFileSync('artifacts/baseline-verification/evidence/A.wav').toString('base64'));
  assert.ok(language.every(([request, response, count]) => request === response && count > 0));
  console.log('PASS uploadForAnalysis -> /analyze -> Whisper', language);
} finally {
  await b.close();
}
