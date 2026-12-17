import { browser, setup, base } from '../../phase2/tests/browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const b = await browser();
let failures = 0,
  total = 0;
const quick = process.argv.includes('quick');
const sizes = [
  [390, 844],
  [1280, 720],
  [768, 1024],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];
try {
  const { p, trace } = await setup(b);
  p.setDefaultTimeout(6000);
  await p.reload();
  await p.evaluate(async (encoded) => {
    const m = await import('/src/session-store.ts');
    const mediaId = await m.savePendingMedia(
      new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
      'test.webm',
      'video/webm',
    );
    const report = {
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
      subtitle_segments: Array.from({ length: 50 }, (_, i) => ({
        t_start: i,
        t_end: i + 1,
        text: '긴 전사문 '.repeat(12) + 'word'.repeat(60),
        words: [],
      })),
      score_timeline: [
        { t: 5, score: 72 },
        { t: 10, score: 66 },
      ],
      annotated_moments: [
        {
          axis: 'delivery',
          t: 8,
          quality: 'mistake',
          title: '속도 확인',
          impact: -8,
          coach_comment: '8초 확인',
        },
      ],
    };
    const row = {
      sessionId: 'qa',
      attempt: 'last',
      goal: ['말 속도'],
      type: 'casual',
      project: '발표 리허설',
      createdAt: '2026-12-11',
      mediaId,
      report,
    };
    for (let i = 0; i < 60; i++)
      m.saveCompletedSession({
        ...row,
        project: '기록 ' + i + ' ' + 'long'.repeat(40),
        attempt: 'n' + i,
        report: { ...report, subtitle_segments: [] },
      });
    m.saveCompletedSession(row);
  }, fs.readFileSync('artifacts/baseline-verification/evidence/original.webm').toString('base64'));
  await p.evaluate(
    async ([answer, encoded]) => {
      const { save } = await import('/src/drills.ts');
      const item = {
        id: 'qa',
        exam: 'toeic',
        question: 'office',
        created: Date.now(),
        title: '토익스피킹 · 재택근무',
        audio: new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], { type: 'audio/wav' }),
        result: answer,
      };
      for (let i = 0; i < 80; i++) await save({ ...item, id: 'row' + i });
      await save({ ...item, result: { ...answer, text: answer.text.repeat(250) } });
    },
    [
      JSON.parse(fs.readFileSync('.venv/phase3-result.json')),
      fs.readFileSync('.venv/phase3.wav').toString('base64'),
    ],
  );
  for (const theme of quick ? ['light'] : ['light', 'dark']) {
    await p.evaluate((theme) => localStorage.setItem('speakup-theme', theme), theme);
    for (const [width, height] of quick ? sizes.slice(0, 3) : sizes) {
      await p.setViewportSize({ width, height });
      const tag = width + 'x' + height + '-' + theme;
      async function go(route) {
        await p.goto(base + route);
        await p.waitForTimeout(155);
      }
      async function check(name, required, shot = true) {
        await p.waitForTimeout(60);
        const issues = await p.evaluate((required) => {
          const problems = [];
          const doc = document.documentElement;
          if (doc.scrollWidth > innerWidth || doc.scrollHeight > innerHeight || scrollX || scrollY)
            problems.push(['page', doc.scrollWidth, doc.scrollHeight, scrollX, scrollY]);
          const label = (e) => e.id || e.className || e.localName;
          for (const selector of required.split(',')) {
            const e = document.querySelector(selector);
            if (!e || !e.offsetHeight) {
              problems.push(['missing', selector]);
              continue;
            }
            const r = e.getBoundingClientRect();
            if (
              r.left < -0.5 ||
              r.top < -0.5 ||
              r.right > innerWidth + 0.5 ||
              r.bottom > innerHeight + 0.5 ||
              !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            )
              problems.push(['control', selector, r.x, r.y, r.width, r.height]);
          }
          const dialog = document.querySelector('dialog[open]');
          for (const e of (dialog || document.body).querySelectorAll('*')) {
            if (
              !e.clientWidth ||
              !e.clientHeight ||
              e.matches('input,select,svg,svg *,canvas,video,audio,textarea') ||
              e.closest('[inert]')
            )
              continue;
            const s = getComputedStyle(e);
            if (e.scrollWidth > e.clientWidth + 2)
              problems.push(['width', label(e), e.scrollWidth - e.clientWidth]);
            if (e.scrollHeight > e.clientHeight + 2 && ['hidden', 'clip'].includes(s.overflowY))
              problems.push(['clip', label(e), e.scrollHeight - e.clientHeight]);
            const controls = [...e.children].filter(
              (c) =>
                c.matches('button,a,.btn,label,h1,h2,strong,span,input,p') &&
                c.offsetHeight &&
                getComputedStyle(c).position !== 'absolute',
            );
            controls.forEach((a, i) => {
              const x = a.getBoundingClientRect();
              for (const b of controls.slice(i + 1)) {
                const y = b.getBoundingClientRect();
                if (
                  Math.min(x.bottom, y.bottom) > Math.max(x.y, y.y) + 2 &&
                  Math.min(x.right, y.right) > Math.max(x.x, y.x) + 2
                )
                  problems.push(['overlap', label(a), label(b)]);
              }
            });
          }
          return [...new Set(problems.map((x) => JSON.stringify(x)))].slice(0, 12);
        }, required);
        if (issues.length) failures++;
        total++;
        console.log(tag, name, issues.length ? issues.join(' ') : 'PASS');
        if (
          shot &&
          (quick ||
            [390, 1440].includes(width) ||
            ['practice', 'report', 'lesson', 'answer-coach'].includes(name))
        ) {
          const path = 'artifacts/phase3/after/' + name + '-' + tag;
          await p.screenshot({ path: path + '.jpg', quality: 76 });
          if (!quick && [390, 1440].includes(width))
            await p.screenshot({ path: path + '-full.jpg', quality: 76, fullPage: true });
        }
      }
      await go('index.html');
      await check('home', '.home a:first-child,.home a:last-child,#theme');
      await go('create-project.html');
      await check('setup', '#start-session,#logout-btn');
      await p.evaluate(
        () => (document.querySelector('#wizard-error').textContent = '긴 오류 메시지 '.repeat(500)),
      );
      await check('error', '#start-session,#prev-step', false);
      await p.fill('#project-name', '발표 연습');
      await p.click('#start-session');
      await check('focus', '#start-session,#prev-step,.chip:last-child');
      await p.click('[data-mode-choice=existing]');
      await check('existing', '#start-session,#prev-step', false);
      await p.click('[data-mode-choice=new]');
      assert.equal(await p.inputValue('#project-name'), '발표 연습');
      await go(
        'practice.html?project=일반연습&goal=말 속도,시선 처리,필러 표현,침묵 구간,자세,표정,제스처,논리 흐름,목소리 톤,자신감',
      );
      await p.waitForSelector('[data-mode=voice]:enabled');
      await check(
        'practice',
        '[data-mode=camera],[data-mode=voice],[data-mode=avatar],#btn-start,#btn-stop,#right-sidebar-toggle',
      );
      if (width <= 1180) await p.click('#right-sidebar-toggle');
      await p.fill('#agent-chat-input', '입력 보존');
      await p.evaluate(() => {
        const el = document.createElement('p');
        el.textContent = 'LongAnswer'.repeat(800);
        el.className = 'agent-bubble';
        document.querySelector('#agent-chat-feed').append(el);
      });
      await check('agent', '#agent-chat-input,.agent-send-button,#btn-stop');
      await p.click('#right-sidebar-toggle');
      await p.click('#right-sidebar-toggle');
      assert.equal(await p.inputValue('#agent-chat-input'), '입력 보존');
      if (width <= 1180) await p.click('#right-sidebar-toggle');
      await p.click('[data-mode=voice]');
      await p.waitForSelector('#btn-start:enabled');
      await p.click('#btn-start');
      await p.waitForSelector('#btn-stop:enabled');
      await p.waitForFunction(() => document.querySelector('.timer').textContent !== '00:00');
      await check('record', '#btn-pause,#btn-stop,.timer');
      await p.click('#btn-pause');
      await check('paused', '#btn-stop,#btn-pause', false);
      p.once('dialog', (d) => d.accept());
      await go('report.html?session=last');
      await p.waitForSelector('#replay');
      await check('report', '#retry-link,#replay,#print-link,#download-video-link');
      await p.click('#transcript summary');
      await check('transcript', '#retry-link,#replay', false);
      await p.click('#replay');
      await p.evaluate(
        () => (document.querySelector('#modal-feedback').textContent = '긴 피드백 '.repeat(1000)),
      );
      await check('modal', '#modal-play,#modal-forward,[data-close-modal]');
      await p.keyboard.press('Escape');
      assert(await p.locator('#transcript').evaluate((e) => e.open));
      await go('dashboard.html');
      await check('history', '[data-view=english],#theme,.dashboard-nav .btn-primary');
      await p.click('[data-view=english]');
      await check('reviews', '[data-view=growth],#theme', false);
      assert.equal(await p.locator('#attempts a').count(), 81);
      await p.click('[data-view=growth]');
      await check('growth', '[data-view=reports],#theme');
      for (const [route, button] of [
        ['loading', '[data-theme-toggle]'],
        ['focus-selection', '#btn-start'],
        ['practice-situation', '#btn-next'],
      ]) {
        await go(route + '.html');
        await check(route, button, false);
      }
      await go('english.html?exam=toeic');
      await p.waitForSelector('#actions button');
      await check('lesson', '#actions button,#timed,#items button');
      await p.click('#timed');
      await check('timed', '#actions button,#drill', false);
      await go('english.html?exam=toeic&id=qa');
      await p.waitForSelector('[data-tab=text]');
      for (const tab of ['text', 'signals', 'coach', 'text']) {
        await p.click('[data-tab=' + tab + ']');
        if (tab === 'text') assert((await p.innerText('#data')).length > 20000);
        await check(
          'answer-' + tab,
          '#actions .btn-primary,#actions .btn-ghost,[data-tab=coach]',
          tab === 'coach',
        );
      }
      await p.click('#actions .btn-ghost');
      assert.equal(await p.innerText('#items [aria-pressed=true]'), '협업');
      await go('english.html?exam=opic');
      await check('opic', '#actions button,#timed', false);
    }
  }
  console.log({ total, failures, errors: [...new Set(trace.errors)] });
  assert.equal(failures + trace.errors.length, 0);
} finally {
  await b.close();
}
