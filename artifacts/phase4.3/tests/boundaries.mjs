import { browser, base, setup, select } from './browser.mjs';
import assert from 'node:assert/strict';

const b = await browser();
try {
  const { p, trace } = await setup(b);
  await select(p, 'avatar');
  await p.waitForSelector('#btn-start:enabled');
  const check = await p.evaluate(async () => {
    const { computeGrowth } = await import('/src/growth-metrics.ts');
    const { findPreviousSession, comparable } = await import('/src/report-utils.ts');
    const item = (mode, day, vision) => ({
      mode,
      project: 'qa',
      createdAt: '2026-12-' + day,
      source: 'live',
      report: {
        annotated_moments: [],
        score_timeline: [],
        evidence_clips: [],
        accuracy_overall: day,
        accuracy_per_axis: [
          { axis: 'delivery', available: true, score: 50 },
          { axis: 'gaze', available: vision, score: vision ? 70 : null },
        ],
      },
    });
    const rows = [
      item('camera', 15, true),
      item('voice', 14, false),
      item('avatar', 13, true),
      item('camera', 12, false),
      item('camera', 11, true),
    ];
    return [
      comparable(rows).map((x) => x.createdAt),
      findPreviousSession(rows, rows[0]).createdAt,
      ...rows.slice(1).map((row) => computeGrowth([rows[0], row]).some((d) => d.key === 'overall')),
    ];
  });
  assert.deepEqual(check, [['2026-12-15', '2026-12-11'], '2026-12-11', false, false, false, true]);
  console.log('PASS comparison gated by mode and available axes', check);
  const start = p.waitForRequest('**/session/start');
  await p.click('#btn-start');
  await p.waitForSelector('#btn-stop:enabled');
  const key = (await start).postDataJSON();
  assert.equal(
    (await p.request.post(base + 'session/start', { data: { ...key, mode: 'camera' } })).status(),
    409,
  );
  console.log('PASS attempt mode locked on server');
  await p.waitForTimeout(4500);
  await p.click('#btn-pause');
  await p.evaluate(() => {
    const old = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, ...args) {
      if (v.binding?.kind === 'audio') {
        IDBObjectStore.prototype.put = old;
        throw new DOMException('test quota', 'QuotaExceededError');
      }
      return old.call(this, v, ...args);
    };
  });
  await p.route('**/analyze', (r) => r.fulfill({ status: 503, json: { error: 'test unavailable' } }), {
    times: 1,
  });
  await p.click('#btn-stop');
  await p.waitForSelector('#rescue');
  assert.ok((await p.getAttribute('#rescue', 'download')).endsWith('.avatar.webm'));
  assert.ok(await p.evaluate(() => snapshot().tracks.every((t) => t[1] === 'ended')));
  await p.click('#btn-stop');
  await p.waitForSelector('.loading-note button');
  assert.equal(trace.writes.filter((w) => w.path === 'avatar').length, 1);
  const result = await p.evaluate(async () => {
    const store = await import('/src/session-store.ts');
    const pending = store.getPendingAnalysis();
    const audio = await store.sessionMedia(pending, 'analysis');
    const forged = await store.sessionMedia({ ...pending, analysisAudioId: pending.mediaId }, 'analysis');
    const noAudio = await store.sessionMedia({ ...pending, analysisAudioId: undefined }, 'analysis');
    return [audio.blob.type, forged, noAudio];
  });
  assert.deepEqual(result, ['audio/webm;codecs=opus', null, null]);
  console.log('PASS stop paused, quota retry reuses avatar; missing or swapped mic fails closed');
  await p.click('.loading-note button');
  await p.waitForSelector('#replay', { timeout: 250000 });
  const requests = trace.files.filter((f) => f.path === '/analyze');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].sha, requests[1].sha);
  assert.ok(requests.every((f) => f.mime.startsWith('audio/')));
  console.log('PASS analysis 503 -> resume 410 -> mic only retry', requests[0].sha);
  assert.ok(await p.isHidden('#avatar-toggle-link'));
  assert.deepEqual(trace.errors, []);
} finally {
  await b.close();
}
