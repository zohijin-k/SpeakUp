import { setup, browser, base } from '../../phase2/tests/browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const stage = process.argv[2];
assert(['before', 'after'].includes(stage));
const root = process.env.QA_ROOT || base;
const b = await browser();
let problems = 0;
const dir = 'artifacts/phase4.3/' + stage + '/';
const sizes = [
  [1024, 768],
  [1440, 900],
  [1280, 800],
  [768, 1024],
  [390, 844],
  [320, 568],
].map(([w, h]) => [w, h, 'light']);
async function shots(p, name) {
  for (const [width, height, theme] of sizes) {
    await p.setViewportSize({ width, height });
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.waitForTimeout(180);
    const overflow = await p.evaluate(() => {
      const d = document.documentElement;
      const issues = [];
      if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight || scrollX || scrollY)
        issues.push('page');
      for (const el of document.querySelectorAll('body *')) {
        if (!el.clientHeight || !el.clientWidth || el.matches('svg *,input,select,textarea,audio,video'))
          continue;
        if (getComputedStyle(el).overflowY === 'auto' && el.scrollHeight > el.clientHeight + 3)
          issues.push(
            'scroll ' + (el.id || el.className || el.tagName) + ' ' + (el.scrollHeight - el.clientHeight),
          );
        if (el.scrollWidth > el.clientWidth + 2)
          issues.push('width ' + (el.id || el.className || el.tagName));
        if (
          el.scrollHeight > el.clientHeight + 2 &&
          ['clip', 'hidden'].includes(getComputedStyle(el).overflowY)
        )
          issues.push('clip ' + (el.id || el.className || el.tagName));
      }
      const panel = document.querySelector('dialog[open]') || document;
      for (const el of panel.querySelectorAll('a,button,select,input,summary')) {
        if (
          !el.offsetWidth ||
          !el.offsetHeight ||
          el.closest('.scroll,#data,.report-main,#recent-practice') ||
          el.disabled
        )
          continue;
        const r = el.getBoundingClientRect();
        if (
          r.left < -1 ||
          r.right > innerWidth + 1 ||
          r.top < -1 ||
          r.bottom > innerHeight + 1 ||
          !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
          issues.push('control ' + (el.id || el.textContent));
      }
      return issues;
    });
    if (overflow.length) {
      if (overflow.some((x) => !x.startsWith('scroll '))) problems++;
      console.log(name, width, theme, overflow.slice(0, 5));
    }
    if (!process.argv.includes('compact'))
      await p.screenshot({ path: dir + name + '-' + width + '-' + theme + '.jpg', quality: 87 });
  }
  console.log(name);
}
try {
  const guest = await b.newPage();
  await guest.route('https://**/*', (r) => r.abort());
  await guest.goto(root + 'home.html');
  await guest.waitForSelector('.home');
  await shots(guest, 'entry');
  await guest.setViewportSize({ width: 1440, height: 900 });
  await guest.click('.home header .link');
  await guest.waitForSelector('dialog[open]');
  await shots(guest, 'guide');
  await guest.goto(root + 'create-project.html?return=toeic');
  await guest.waitForSelector('#login-btn:enabled');
  await shots(guest, 'login');
  const { p, trace } = await setup(b);
  await p.goto(root + 'create-project.html');
  await p.evaluate(
    async ([result, wav]) => {
      const { save } = await import('/src/toeic/store.ts');
      const blob = new Blob([Uint8Array.from(atob(wav), (x) => x.charCodeAt(0))], { type: 'audio/wav' });
      const take = { id: crypto.randomUUID(), question: 's1q3', elapsed: 30000, bytes: blob.size, result };
      await save(
        {
          id: crypto.randomUUID(),
          created: new Date('2026-12-17T14:30:00+09:00').getTime(),
          mode: 'drill',
          questions: ['s1q3'],
          timed: true,
          complete: true,
          reason: '',
          takes: [take],
        },
        take,
        blob,
      );
    },
    [
      JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json')).s1q3,
      fs.readFileSync('.venv/phase3.wav').toString('base64'),
    ],
  );
  await p.evaluate(async () => {
    const { savePendingMedia, saveCompletedSession } = await import('/src/session-store.ts');
    const { audio, list } = await import('/src/toeic/store.ts');
    const blob = await audio((await list())[0].takes[0].id);
    const mediaId = await savePendingMedia(blob, 'speech.wav', 'audio/wav');
    saveCompletedSession({
      sessionId: 'qa',
      attempt: 'demo',
      project: '발표 리허설',
      goal: ['말 속도'],
      type: 'presentation',
      createdAt: '2026-12-17T11:30:00+09:00',
      mediaId,
      report: {
        session_id: 'qa',
        overall_summary: '전달 속도와 문장 사이의 휴식을 확인하세요.',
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
          { t: 1, score: 72 },
          { t: 4, score: 66 },
        ],
        annotated_moments: [],
      },
    });
  });
  for (const [name, path, selector] of [
    ['toeic', 'toeic.html', '.prompt'],
    ['review', 'toeic.html?review#history', '.entry'],
    ['opic', 'english.html?exam=opic', '#actions button'],
    ['speaking', 'create-project.html', '#project-name'],
    ['studio', 'practice.html?project=발표%20연습', '[data-mode=voice]:enabled'],
    ['history', 'dashboard.html', '#reports'],
    ['report', 'report.html?session=demo', '#replay'],
    ['profile', 'profile.html', '#goal'],
    ['home', 'home.html', '#recent-practice'],
  ]) {
    if (process.env.PAGES && !process.env.PAGES.split(',').includes(name)) continue;
    await p.goto(root + path);
    await p.waitForSelector(selector, { timeout: 6000 });
    if (name === 'review') {
      await p.locator('.entry').first().click();
      await p.waitForSelector('.review-grid');
    }
    if (name === 'home') await p.waitForSelector('#recent-practice[aria-busy=false]');
    await shots(p, name);
    if (name === 'profile') {
      for (const panel of ['account', 'media']) {
        await p.click('[data-panel=' + panel + ']');
        await shots(p, panel);
      }
    }
    if (name === 'history') {
      await p.evaluate(
        async (samples) => {
          const { save, list, audio } = await import('/src/toeic/store.ts');
          const run = (await list())[0];
          const blob = await audio(run.takes[0].id);
          for (const [i, result] of samples.entries()) {
            const take = { ...run.takes[0], id: crypto.randomUUID(), result, question: 's' + (i + 2) + 'q3' };
            await save(
              {
                ...run,
                id: crypto.randomUUID(),
                created: run.created - (i + 1) * 86400000,
                takes: [take],
                questions: [take.question],
              },
              take,
              blob,
            );
          }
        },
        [2, 3, 4, 5].map((n) => JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json'))['s' + n + 'q3']),
      );
      await p.goto(root + 'dashboard.html#growth');
      await p.reload();
      await p.waitForSelector('#graph svg', { timeout: 5000 });
      await shots(p, 'growth');
    }
    if (name === 'report') {
      if (stage === 'after') {
        await p.click('#more-actions');
        await p.waitForSelector('#print-link');
        await p.keyboard.press('Escape');
        await p.click('#sheet-next');
        await p.waitForSelector('#priority-card');
        await p.click('#sheet-prev');
        await p.waitForSelector('.report-header');
      }
      for (const view of ['timeline', 'metrics', 'summary']) {
        await p.click('[data-report=' + view + ']');
        const section = {
          timeline: '.chart-card',
          metrics: '.expert-metrics-card',
          summary: '.report-header',
        }[view];
        await p.waitForSelector(section);
        assert(await p.isVisible('#replay'));
        assert(await p.isVisible('#retry-link'));
        if (view !== 'summary') await shots(p, view);
        if (stage === 'after' && view === 'metrics') {
          await p.click('#sheet-next');
          await p.waitForSelector('.expert-metric-item:visible');
          await p.emulateMedia({ media: 'print' });
          assert.equal(await p.locator('.expert-metric-item:visible').count(), 8);
          await p.emulateMedia({ media: 'screen' });
        }
      }
    }
    if (name === 'toeic') {
      await p.getByLabel('유형', { exact: true }).selectOption({ index: 3 });
      await shots(p, 'schedule');
      {
        await p.getByLabel('유형', { exact: true }).selectOption({ index: 1 });
        await shots(p, 'photo');
        await p.getByRole('button', { name: '모의고사', exact: true }).click();
        await shots(p, 'mock');
      }
    }
  }
  assert.deepEqual(trace.errors, []);
  if (stage === 'after') assert.equal(problems, 0);
} finally {
  await b.close();
}
