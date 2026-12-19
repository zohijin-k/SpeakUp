// Phase 5.2 shared helpers. Virtual devices, muted output, disposable QA stack only.
// `before` is the Frontend V1 source (b6305f3) served on 15176, `after` is the working tree on 15175.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { browser, setup as signup, base, hash } from '../../phase4.3/tests/browser.mjs';

export { browser, base, hash, assert, fs };
export const dir = 'artifacts/phase5.2/';
export const origins = { before: 'http://127.0.0.1:15176/', after: base };
export const sizes = [
  [1920, 1080],
  [1440, 900],
  [1280, 800],
  [1280, 720],
  [768, 1024],
  [390, 844],
  [320, 568],
];
const rows = fs
  .readFileSync('artifacts/phase5.1/evidence/final-after.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
export const sample = (id) => {
  const r = rows.find((x) => x.id === id);
  const clip = fs.readFileSync('artifacts/phase5.1/evidence/final/' + id + '.webm');
  assert.equal(hash(clip), r.sha);
  return { r, encoded: clip.toString('base64') };
};

// The Phase 4.3 helper signs a new account up on 15175. Cookies are host-scoped, so the same
// disposable account is also valid on the baseline origin.
export async function setup(b, stage = 'after', fault = '') {
  const { p, trace } = await signup(b, fault);
  p.setDefaultTimeout(20000);
  const root = origins[stage];
  if (stage === 'before') await p.goto(root + 'create-project.html', { waitUntil: 'networkidle' });
  return { p, trace, root };
}

// Real local analysis results recorded in Phase 5.1 and their real synthetic recordings.
export async function seedToeic(p, items) {
  const ids = [];
  for (const [n, { id, hours, mode = 'drill', timed = true, confirm }] of items.entries()) {
    const { r, encoded } = sample(id);
    ids.push(
      await p.evaluate(
        async ({ r, encoded, created, mode, timed, confirm }) => {
          const { save, graded } = await import('/src/toeic/store.ts');
          const clip = new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], {
            type: 'audio/webm',
          });
          const take = {
            id: crypto.randomUUID(),
            question: r.q,
            elapsed: r.auto.metrics.seconds * 1000,
            bytes: clip.size,
            result: graded.parse(r.auto),
          };
          if (confirm) take.confirmed = { text: r.text, task: graded.shape.task.parse(r.review) };
          const run = {
            id: crypto.randomUUID(),
            created,
            mode,
            timed,
            complete: true,
            questions: [r.q],
            takes: [take],
            reason: '',
          };
          await save(run, take, clip);
          return run.id;
        },
        { r, encoded, created: Date.now() - (hours ?? items.length - n) * 3600000, mode, timed, confirm },
      ),
    );
  }
  return ids;
}
export async function seedOpic(p, items) {
  const ids = [];
  for (const [n, { id, hours, confirm, analyzed = true }] of items.entries()) {
    const { r, encoded } = sample(id);
    ids.push(
      await p.evaluate(
        async ({ r, encoded, created, confirm, analyzed }) => {
          const { save, grade, task } = await import('/src/opic/store.ts');
          const q = (await (await fetch('/api/opic')).json()).find((q) => q.question_id === r.q);
          const run = {
            id: crypto.randomUUID(),
            created,
            level: q.difficulty,
            seed: 0,
            survey: [],
            recent: [],
            rev: 0,
            mock: false,
            questions: [{ ...q, reason: '직접 선택' }],
            answers: [],
            plays: 0,
          };
          const answer = {
            id: crypto.randomUUID(),
            created,
            elapsed: r.auto.metrics.seconds * 1000,
            skipped: false,
            plays: 1,
          };
          if (analyzed) answer.result = grade.parse(r.auto);
          if (confirm) answer.confirmed = { text: r.text, task: task.parse(r.review) };
          await save(
            run,
            { answers: [answer], end: '완료' },
            new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], { type: 'audio/webm' }),
          );
          return run.id;
        },
        { r, encoded, created: Date.now() - (hours ?? items.length - n) * 3600000, confirm, analyzed },
      ),
    );
  }
  return ids;
}

// A free-practice report recorded by sessions.mjs on the QA stack with the real local pipeline.
export async function seedReports(p, modes = ['voice', 'camera', 'avatar']) {
  for (const mode of modes) {
    const file = '.venv/phase52-' + mode + '.json';
    if (!fs.existsSync(file)) continue;
    const { session, media, type } = JSON.parse(fs.readFileSync(file, 'utf8'));
    await p.evaluate(
      async ({ session, media, type }) => {
        const store = await import('/src/session-store.ts');
        const blob = new Blob([Uint8Array.from(atob(media), (c) => c.charCodeAt(0))], { type });
        const kind = session.mode === 'voice' ? 'audio' : session.mode === 'avatar' ? 'avatar' : 'original';
        const mediaId = await store.savePendingMedia(blob, session.filename || 'replay.webm', type, {
          attempt: session.attempt,
          mode: session.mode,
          kind,
        });
        store.saveCompletedSession({ ...session, mediaId });
      },
      { session, media, type },
    );
  }
}

// Page scroll, horizontal overflow, clipped panels and controls that are hidden or off screen.
// Regions that are meant to scroll are reported as `scroll` and are not failures by themselves.
export const audit = (p, scrollers = '') =>
  p.evaluate((scrollers) => {
    const d = document.documentElement;
    const issues = [];
    if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight || scrollX || scrollY) issues.push('page');
    for (const el of document.querySelectorAll('body *')) {
      if (!el.clientHeight || !el.clientWidth || el.matches('svg *,input,select,textarea,audio,video,canvas'))
        continue;
      const style = getComputedStyle(el);
      if (style.overflowY === 'auto' && el.scrollHeight > el.clientHeight + 3)
        issues.push('scroll ' + (el.id || el.className || el.tagName));
      if (el.scrollWidth > el.clientWidth + 2 && style.overflowX !== 'auto')
        issues.push('width ' + (el.id || el.className || el.tagName));
      if (el.scrollHeight > el.clientHeight + 2 && ['clip', 'hidden'].includes(style.overflowY))
        issues.push('clip ' + (el.id || el.className || el.tagName));
    }
    const panel = document.querySelector('dialog[open]') || document;
    // A control inside a region that scrolls is reachable by scrolling that region only.
    const scrolled = (el) => {
      for (let n = el.parentElement; n; n = n.parentElement)
        if (
          (getComputedStyle(n).overflowY === 'auto' || (scrollers && n.matches(scrollers))) &&
          n.scrollHeight > n.clientHeight + 3
        )
          return true;
      return false;
    };
    for (const el of panel.querySelectorAll('a,button,select,input,summary,textarea')) {
      if (!el.offsetWidth || !el.offsetHeight || el.disabled) continue;
      // Content of a closed disclosure is not rendered until it is opened.
      const fold = el.closest('details:not([open])');
      if (fold && !el.matches('summary')) continue;
      const r = el.getBoundingClientRect();
      if (scrolled(el)) continue;
      if (
        r.left < -1 ||
        r.right > innerWidth + 1 ||
        r.top < -1 ||
        r.bottom > innerHeight + 1 ||
        !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      )
        issues.push('control ' + (el.id || el.textContent.trim().slice(0, 18)));
      else if (matchMedia('(max-width:700px)').matches && el.matches('button,a.btn,select') && !el.closest('.spoken') && r.height < 40)
        issues.push('touch ' + Math.round(r.height) + ' ' + (el.id || el.textContent.trim().slice(0, 18)));
    }
    return issues;
  }, scrollers);
