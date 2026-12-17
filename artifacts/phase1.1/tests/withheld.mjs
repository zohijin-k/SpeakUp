import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { launch } from './silent.mjs';

// Short speech inside a synthetic, featureless video. No device capture.
const clip = execFileSync('.venv/bin/ffmpeg', [
  '-v',
  'error',
  '-nostdin',
  '-f',
  'lavfi',
  '-i',
  'color=s=256x144:r=12',
  '-i',
  'artifacts/baseline-verification/evidence/K.wav',
  '-t',
  '3.6',
  '-c:v',
  'libx264',
  '-c:a',
  'aac',
  '-movflags',
  'frag_keyframe+empty_moov',
  '-f',
  'mp4',
  'pipe:1',
]);
const b = await launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(90000);
  const base = 'http://127.0.0.1:15175/';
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
  const attempt = crypto.randomUUID();
  await p.evaluate(
    async (id) =>
      (await import('/src/app-api.ts')).signupUser(id + '@example.test', crypto.randomUUID(), 'fixture'),
    attempt,
  );
  await p.reload();
  const sid = await p.evaluate(
    async ([attempt, media]) => {
      const api = await import('/src/app-api.ts');
      const store = await import('/src/session-store.ts');
      const s = await api.saveRemoteSession({
        user_id: api.getActiveUser().id,
        title: '보류 시험',
        scenario: 'presentation',
        focus_goals: ['말 속도'],
      });
      const mediaId = await store.savePendingMedia(
        new Blob([Uint8Array.from(atob(media), (x) => x.charCodeAt(0))]),
        'sample.mp4',
        'video/mp4',
      );
      store.setPendingAnalysis({
        sessionId: s.id,
        attempt,
        mediaId,
        scenario: 'presentation',
        type: 'presentation',
        source: 'upload',
        createdAt: new Date().toISOString(),
        project: s.title,
        goal: s.focus_goals,
        filename: 'sample.mp4',
        mimeType: 'video/mp4',
        stages: { media: { status: 'complete' } },
      });
      return s.id;
    },
    [attempt, clip.toString('base64')],
  );
  const requests = [];
  p.on('request', (r) => {
    if (r.url().endsWith('session/end')) requests.push(r.postDataJSON().prepare);
  });
  await p.goto(base + 'loading.html?session=' + sid + '&attempt=' + attempt);
  await p.waitForFunction(
    () => location.pathname.endsWith('report.html') || document.body.innerText.includes('마무리하지 못'),
  );
  assert.match(p.url(), /report\.html/, (await p.innerText('body')).slice(-180));
  await p.waitForSelector('#replay');
  await p.reload();
  await p.waitForSelector('#replay');
  assert.match(await p.innerText('#ai-summary'), /정량 리포트 · AI 해석 보류.*8초/);
  assert.equal(await p.locator('#ai-summary a,[data-evidence]').count(), 0);
  assert.equal(await p.locator('.coaching-summary-card:visible, #next-goals-list:visible').count(), 0);
  assert.doesNotMatch(await p.innerText('body'), /분석 중/);
  const remote = (await (await p.request.get(base + 'api/sessions')).json()).sessions[0];
  assert.equal(remote.status, 'quantitative');
  assert.equal(remote.last_report.ai_status, 'withheld');
  assert.equal(remote.last_report.overall_summary, '');
  assert.deepEqual(requests, [true]);
  const size = await p.evaluate(async (attempt) => {
    const store = await import('/src/session-store.ts');
    return (await store.loadPendingMedia(store.getCompletedSession(attempt).mediaId)).blob.size;
  }, attempt);
  assert.equal(size, clip.length);
  console.log(
    'PASS 3.6s upload via stored media, only prepare, withheld after reload, no AI claims or retry link, preserved',
    size,
    'bytes',
  );
} finally {
  await b.close();
}
