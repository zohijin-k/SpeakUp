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

// Virtual microphone for the earlier one-question drill: a Web Audio stream fed with synthetic speech from
// the Phase 5.1 sample set. The clip named in localStorage.qaClip plays when a recording starts.
export async function mic(p, ids) {
  const clips = Object.fromEntries(ids.map((id) => [id, sample(id)]));
  await p.addInitScript((clips) => {
    const prior = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const start = MediaRecorder.prototype.start;
    let ctx, out;
    const count = (key) => localStorage.setItem('qa-' + key, String(Number(localStorage.getItem('qa-' + key) || 0) + 1));
    window.qa = {};
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (c.video) {
        count('video');
        return prior(c);
      }
      ctx = new AudioContext();
      out = ctx.createMediaStreamDestination();
      count('streams');
      return out.stream;
    };
    MediaRecorder.prototype.start = function (...args) {
      count('recordings');
      const name = localStorage.qaClip;
      if (ctx && name)
        ctx.decodeAudioData(Uint8Array.from(atob(clips[name]), (ch) => ch.charCodeAt(0)).buffer).then((buffer) => {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(out);
          source.start(ctx.currentTime + 0.5);
          window.qa.playing = buffer.duration;
        });
      return start.apply(this, args);
    };
  }, Object.fromEntries(Object.entries(clips).map(([id, c]) => [id, c.encoded])));
  return {
    use: (id) => p.evaluate((id) => ((window.qa.playing = 0), localStorage.setItem('qaClip', id)), id),
    speak: async (id) => {
      await p.waitForFunction(() => window.qa.playing > 0);
      await p.waitForTimeout((clips[id].r.auto.metrics.seconds + 1.6) * 1000);
    },
    counts: () =>
      p.evaluate(() => Object.fromEntries(['streams', 'recordings', 'video'].map((k) => [k, Number(localStorage.getItem('qa-' + k) || 0)]))),
  };
}

// Answers recorded with the earlier OPIc drill as the Frontend V1 source (b6305f3) stored them
// (legacy-seed.mjs). They are written with the plain IndexedDB API, not with the current store code, so
// the page under test reads data exactly as an existing account holds it.
export const legacyFile = '.venv/phase52-legacy.json';
export async function seedLegacy(p) {
  const { items } = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
  await p.evaluate(async (items) => {
    const { scoped } = await import('/src/app-api.ts');
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(scoped('speakup-drills'), 1);
      req.onupgradeneeded = () => req.result.createObjectStore('answers', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction('answers', 'readwrite');
    for (const { audio, type, sha, ...rest } of items)
      tx.objectStore('answers').put({
        ...rest,
        audio: new Blob([Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))], { type }),
      });
    await new Promise((resolve, reject) => ((tx.oncomplete = resolve), (tx.onabort = () => reject(tx.error))));
    db.close();
  }, items);
  return items;
}
export const clearLegacy = (p) =>
  p.evaluate(async () => {
    const { scoped } = await import('/src/app-api.ts');
    await new Promise((resolve, reject) => {
      const req = indexedDB.open(scoped('speakup-drills'), 1);
      req.onsuccess = () => {
        const tx = req.result.transaction('answers', 'readwrite');
        tx.objectStore('answers').clear();
        tx.oncomplete = () => (req.result.close(), resolve());
        tx.onabort = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  });
// Stored drill answers with the hash of each recording, read with the plain IndexedDB API.
export const drills = (p) =>
  p.evaluate(async () => {
    const { scoped } = await import('/src/app-api.ts');
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(scoped('speakup-drills'), 1);
      req.onupgradeneeded = () => req.result.createObjectStore('answers', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const all = await new Promise((resolve, reject) => {
      const req = db.transaction('answers').objectStore('answers').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const out = [];
    for (const { audio, ...rest } of all) {
      const bytes = new Uint8Array(await audio.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      out.push({
        ...rest,
        type: audio.type,
        sha: [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join(''),
        audio: btoa(binary),
      });
    }
    return out.sort((a, b) => a.created - b.created);
  });
