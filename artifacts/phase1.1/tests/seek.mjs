import { launch } from './silent.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const b = await launch({ channel: 'chrome', headless: true });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const base = 'http://127.0.0.1:15175/';
  await p.route('https://**/*', (r) =>
    r.request().url().endsWith('chart.umd.min.js') ? r.fulfill({ path: '.venv/chart.umd.min.js' }) : r.abort(),
  );
  await p.goto(base + 'create-project.html', { waitUntil: 'networkidle' });
  await p.evaluate(async () => {
    await (
      await import('/src/app-api.ts')
    ).signupUser(crypto.randomUUID() + '@example.test', crypto.randomUUID(), 'seek');
  });
  await p.reload();
  await p.evaluate(
    async (files) => {
      const m = await import('/src/session-store.ts');
      const [mediaId, avatarMediaId] = await Promise.all(
        files.map((f, i) =>
          m.savePendingMedia(
            new Blob([Uint8Array.from(atob(f), (c) => c.charCodeAt(0))]),
            i + '.webm',
            'video/webm',
          ),
        ),
      );
      const report = {
        session_id: 'qa',
        overall_summary: '합성 시험',
        accuracy_overall: 66,
        accuracy_per_axis: [],
        quality_buckets: {},
        top_priorities: [],
        improvements: [],
        strengths: [],
        training_prescriptions: [],
        evidence_clips: [],
        subtitle_segments: [],
        score_timeline: [
          { t: 5, score: 72 },
          { t: 10, score: 66 },
          { t: 15, score: 74 },
        ],
        annotated_moments: [
          {
            axis: 'delivery',
            t: 8,
            quality: 'mistake',
            title: '합성 시점',
            impact: -8,
            coach_comment: '8초 확인',
          },
        ],
      };
      for (const [attempt, score] of [
        ['a', 50],
        ['b', 66],
        ['b', 67],
      ]) {
        m.saveCompletedSession({
          sessionId: 'qa',
          attempt,
          goal: ['표정'],
          type: 'casual',
          project: '합성 테스트',
          createdAt: attempt === 'a' ? '2026-12-10' : '2026-12-11',
          mediaId,
          avatarMediaId,
          report: { ...report, accuracy_overall: score },
        });
      }
    },
    ['original', 'avatar'].map((x) =>
      fs.readFileSync('artifacts/baseline-verification/evidence/' + x + '.webm').toString('base64'),
    ),
  );
  await p.goto(base + 'report.html?session=b');
  await p.waitForSelector('#replay');
  await p.waitForTimeout(1500);
  for (const type of ['original', 'avatar']) {
    if (type === 'avatar') await p.click('#avatar-toggle-link');
    await p.waitForTimeout(500);
    const pos = await p.evaluate(() => {
      const point = Chart.getChart('score-chart')
        .getDatasetMeta(1)
        .data.find((d) => !d.skip);
      return { x: point.x, y: point.y };
    });
    await p.locator('#score-chart').click({ position: pos });
    await p.waitForFunction(() => Math.abs(document.querySelector('#modal-video').currentTime - 8) < 0.1);
    await p.click('#modal-play');
    await p.waitForFunction(() => document.querySelector('#modal-video').currentTime > 8.1);
    await p.click('[data-close-modal]');
    console.log('PASS synthetic marker', type, '8s+ play');
  }
  await p.goto(base + 'dashboard.html');
  await p.reload();
  await p.waitForSelector('#recent-sessions a');
  assert.equal(await p.locator('#recent-sessions a').count(), 2);
  assert.equal(await p.innerText('[data-metric=average]'), '59');
  console.log('PASS two distinct attempts under one session, duplicate upsert, mean 59');
} finally {
  await b.close();
}
