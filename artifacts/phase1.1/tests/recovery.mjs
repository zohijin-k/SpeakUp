import { launch } from './silent.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const browser = await launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'],
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(65000);
  const base = 'http://127.0.0.1:15175/';
  await p.route('https://**/*', (r) => r.abort());
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(base + 'create-project.html');
  const attempt = crypto.randomUUID();
  await p.evaluate(
    async (attempt) =>
      (await import('/src/app-api.ts')).signupUser(attempt + '@example.test', crypto.randomUUID(), 'fixture'),
    attempt,
  );
  await p.reload();
  const media = fs.readFileSync('artifacts/baseline-verification/evidence/original.webm');
  const legacy = 'legacy-only';
  const sid = await p.evaluate(
    async ([attempt, media, legacy]) => {
      const api = await import('/src/app-api.ts');
      const user = api.getActiveUser();
      localStorage.setItem('speakup-completed-sessions', legacy);
      const s = await api.saveRemoteSession({
        user_id: user.id,
        title: '복구 실험',
        scenario: 'casual',
        focus_goals: ['표정'],
      });
      for (const [role, kind] of [
        ['agent', 'agent_feedback'],
        ['user', 'manual_question'],
      ])
        await api.saveAgentMessage({ session_id: s.id, role, content: 'QA ' + kind, metadata: { kind } });
      const store = await import('/src/session-store.ts');
      const mediaId = await store.savePendingMedia(
        new Blob([Uint8Array.from(atob(media), (x) => x.charCodeAt(0))]),
        'original.webm',
        'video/webm',
      );
      store.setPendingAnalysis({
        sessionId: s.id,
        attempt,
        mediaId,
        scenario: 'casual',
        type: 'casual',
        source: 'live',
        createdAt: new Date().toISOString(),
        project: s.title,
        goal: s.focus_goals,
        filename: 'original.webm',
        mimeType: 'video/webm',
        stages: { recording: { status: 'complete' }, media: { status: 'complete' } },
      });
      return s.id;
    },
    [attempt, media.toString('base64'), legacy],
  );
  await p.goto(base + 'practice.html?sessionId=' + sid + '&type=casual&project=fixture');
  await p.waitForFunction(() =>
    ['QA agent_feedback', 'QA manual_question'].every((t) =>
      document.querySelector('#agent-chat-feed').innerText.includes(t),
    ),
  );
  assert.match(await p.locator('.agent-session-item').first().getAttribute('href'), /scenario=casual/);
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('초기화 실패'));
  assert.ok(
    await p.evaluate(() =>
      document
        .querySelector('#cam')
        .srcObject.getTracks()
        .every((t) => t.readyState === 'ended'),
    ),
  );
  console.log('PASS restored agent/user messages and scenario, tracks released on blocked model download');
  assert.ok((await p.request.post(base + 'session/start', { data: { session_id: sid, attempt } })).ok());
  let uploads = 0,
    rules = 0,
    evaluations = 0,
    partial;
  await p.route('**/analyze', (r) => {
    uploads++;
    return r.continue();
  });
  await p.route('**/session/end', async (r) => {
    const body = r.request().postDataJSON();
    if (body.prepare) {
      rules++;
      const response = await r.fetch();
      partial = await response.json();
      return r.fulfill({ response });
    }
    if (++evaluations === 1)
      return r.fulfill({ json: { ...partial, ai_status: 'failed', reason: 'simulated output rejection' } });
    assert.equal(body.retry, true);
    return r.continue();
  });
  await p.goto(base + 'loading.html?session=' + sid + '&attempt=' + attempt);
  await p.waitForSelector('#replay');
  const read = () =>
    p.evaluate(async (attempt) => {
      const store = await import('/src/session-store.ts');
      const s = store.getCompletedSession(attempt);
      return {
        score: s.report.accuracy_overall,
        metrics: s.report.accuracy_per_axis,
        stt: s.report.subtitle_segments,
        ai: s.stages.ai.status,
        summary: s.report.overall_summary,
        video: (await store.loadPendingMedia(s.mediaId)).blob.size,
        records: store.getCompletedSessions().length,
      };
    }, attempt);
  const before = await read();
  assert.equal(before.summary, '');
  assert.equal(before.ai, 'failed');
  assert.equal(before.video, media.length);
  assert.match(await p.innerText('#ai-summary'), /정량 리포트/);
  console.log('PASS quantitative UI, simulated AI rejection', before.score, before.video);
  await p.reload();
  let saves = 0;
  await p.route('**/api/sessions', async (r) => {
    if (r.request().method() === 'POST' && r.request().postDataJSON().status === 'completed' && ++saves === 1) {
      return r.fulfill({ status: 503, json: { error: 'simulated database interruption' } });
    }
    return r.continue();
  });
  await p.click('#ai-summary a');
  await p.waitForSelector('.loading-note button', { timeout: 250000 });
  assert.match(await p.innerText('.loading-note'), /simulated database interruption/);
  await p.click('.loading-note button');
  await p.waitForSelector('#replay', { timeout: 250000 });
  assert.equal(saves, 2);
  console.log('PASS simulated final save failure recovered on second write');
  const after = await read();
  assert.equal(after.ai, 'complete');
  assert.deepEqual({ ...after, ai: 'failed', summary: '' }, before);
  assert.deepEqual([uploads, rules, evaluations], [1, 1, 2]);
  assert.equal(await p.evaluate(() => localStorage.getItem('speakup-completed-sessions')), legacy);
  console.log('PASS real Ollama retry, legacy untouched, identical video size/transcript/metrics', {
    uploads,
    rules,
    evaluations,
  });
} finally {
  await browser.close();
}
