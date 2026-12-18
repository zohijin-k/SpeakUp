import { setup, browser, base, dir } from './browser.mjs';
import assert from 'node:assert/strict';
const stage = process.argv[2];
assert(['before', 'after'].includes(stage));
const root = process.env.QA_ROOT || base;
const b = await browser();
try {
  const { p, trace } = await setup(b);
  const shots = async (name, selector) => {
    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 568],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(100);
      const issues = await p.evaluate((selector) => {
        const r = document.querySelector(selector).getBoundingClientRect(),
          e = document.querySelector('.loading-panel');
        return [
          document.documentElement.scrollHeight > innerHeight,
          document.documentElement.scrollWidth > innerWidth,
          r.bottom > innerHeight || r.right > innerWidth || !r.width,
          e.scrollHeight > e.clientHeight + 1,
        ];
      }, selector);
      console.log(name, width, issues);
      if (stage === 'after') assert(!issues.some(Boolean));
      await p.screenshot({ path: dir + stage + '/' + name + '-' + width + '-light.jpg', quality: 87 });
    }
  };
  await p.goto(root + 'create-project.html');
  await p.evaluate(async () => {
    const { savePendingMedia, setPendingAnalysis } = await import('/src/session-store.ts');
    const blob = new Blob(['qa'], { type: 'audio/wav' });
    const mediaId = await savePendingMedia(blob, 'legacy.wav', 'audio/wav');
    setPendingAnalysis({
      sessionId: 'legacy',
      attempt: 'old',
      type: 'free',
      goal: [],
      project: '발표',
      createdAt: new Date().toISOString(),
      source: 'live',
      mediaId,
    });
  });
  let release;
  const gate = new Promise((r) => (release = r));
  await p.route('**/analyze', async (r) => {
    await gate;
    await r.fulfill({ status: 503, json: { error: '음성 분석 서버에 연결할 수 없습니다.' } });
  });
  const pending = p.waitForRequest('**/analyze');
  await p.goto(root + 'loading.html?session=legacy&attempt=old');
  await pending;
  await shots('loading', '.loading-note');
  release();
  await p.waitForSelector('.loading-note button');
  await shots('recovery', '.loading-note button');
  assert.deepEqual(trace.errors, []);
  if (stage === 'after') {
    await p.goto(root + 'report.html?session=missing');
    await p.waitForSelector('.empty-report a');
    await p.click('.empty-report a');
    await p.waitForSelector('#open');
    await p.goto(root + 'loading.html');
    await p.waitForSelector('.loading-note a');
    await p.click('.loading-note a');
    await p.waitForSelector('#open');
    console.log('PASS missing report and missing analysis return to records');
  }
} finally {
  await b.close();
}
