// Browser checks for logic errors found in the December review.
// Serves a production build on a made-up address with every API answer mocked: no server, no
// database, a virtual microphone and muted output.
//
//   bash artifacts/phase4.3/tests/run.sh artifacts/phase6.1/tests/logic.mjs <build folder> [check ...]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch } from '../../phase1.1/tests/silent.mjs';

const dir = path.resolve(process.argv[2]);
const only = process.argv.slice(3);
const base = 'http://localhost:45999/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const bank = (name) =>
  execFileSync('.venv/bin/python', ['-c', `import sys,json;sys.path.insert(0,'services/audio-pipeline/app');import ${name};print(json.dumps(list(${name}.BANK.values())))`], { encoding: 'utf8', maxBuffer: 1e8 });
const banks = { '/api/toeic': bank('toeic'), '/api/opic': bank('opic') };
const opic = JSON.parse(banks['/api/opic']);
const graded = {
  review: { state: 'clear', regions: [] }, text: 'Hello', words: [{ word: ' Hello', start: 0, end: 0.5, prob: 0.99 }],
  uncertain: [], confidence: 0.9, wpm: 100, fillers: [], gaps: [],
  metrics: { seconds: 2, quiet: [], pitch: null, volume: -20, emphasis: null }, feedback: null,
  task: { status: 'checked', checks: [], grammar: [], style: [], corrected: '', spoken: '', notes: [], repeated: [], reading: null, coverage: true, active: 1 },
};

async function open(b, { api, slow = 0, ctx } = {}) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['microphone'], ...ctx });
  await c.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    if (u.origin + '/' !== base) return r.abort();
    if (api && (await api(u, r))) return;
    if (u.pathname === '/api/auth/me') return r.fulfill({ json: { user: { id: 't1', email: 'a@example.test', display_name: 'T' } } });
    if (banks[u.pathname]) return r.fulfill({ body: banks[u.pathname], contentType: 'application/json' });
    if (u.pathname.startsWith('/api/')) return r.abort();
    const f = path.join(dir, decodeURIComponent(u.pathname));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    if (slow && f.endsWith('.mp3')) await new Promise((k) => setTimeout(k, slow));
    return r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' });
  });
  const p = await c.newPage();
  p.on('pageerror', (e) => console.log('page error', e.message));
  p.on('dialog', (d) => d.accept());
  p.setDefaultTimeout(12000);
  return p;
}
async function twice(p, target, gap = 130) {
  const r = await target.boundingBox();
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  for (let i = 0; i < 2; i++) {
    await p.mouse.down();
    await p.waitForTimeout(40);
    await p.mouse.up();
    if (!i) await p.waitForTimeout(gap);
  }
}
const db = (p, name, run, clips = []) =>
  p.evaluate(([name, run, clips, store]) => new Promise((done) => {
    const r = indexedDB.open(name + ':t1');
    r.onsuccess = () => {
      if (!run) {
        const q = r.result.transaction('runs').objectStore('runs').getAll();
        q.onsuccess = () => { r.result.close(); done(q.result); };
        return;
      }
      const t = r.result.transaction(['runs', store], 'readwrite');
      t.objectStore('runs').put(run);
      for (const id of clips) t.objectStore(store).put(new Blob(['x' + id], { type: 'audio/webm' }), id);
      t.oncomplete = () => { r.result.close(); done(); };
    };
  }), [name, run, clips, name.includes('opic') ? 'clips' : 'audio']);
const mock = (extra) => ({
  level: 3, seed: 5, survey: [], recent: [], rev: 1, mock: true, answers: [], plays: 0, end: '',
  questions: opic.slice(0, 7).map((q) => ({ ...q, reason: '' })), ...extra,
});
const eq = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const opicHome = async (p) => {
  await p.goto(base + 'english.html?exam=opic');
  await p.getByText('어떤 이야기를').waitFor();
};
const toeicHome = async (p) => {
  await p.goto(base + 'toeic.html');
  await p.getByRole('button', { name: '연습 시작' }).waitFor();
};
const report = (extra = {}) => ({
  overall_summary: '요약', accuracy_overall: 80, accuracy_per_axis: [{ axis: 'delivery', score: 80, available: true }],
  quality_buckets: {}, score_timeline: [5, 10, 15, 20].map((t) => ({ t, score: 80 })), annotated_moments: [],
  top_priorities: [], strengths: [], improvements: [], training_prescriptions: [], subtitle_segments: [], evidence_clips: [], ...extra,
});
const session = { sessionId: 's1', attempt: 'a1', project: '연습', goal: ['말 속도'], type: 'free', source: 'live', createdAt: new Date().toISOString() };

const checks = {
  async 'OPIc double skip and save'(b) {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const p = await open(b, { ctx: { viewport } });
      await opicHome(p);
      await db(p, 'speakup-opic-v1', mock({ id: 'm1', created: Date.now(), plays: 1 }));
      await p.goto(base + 'english.html?exam=opic&run=m1&take=0');
      await p.getByText('답변 녹음 시작').click();
      await p.waitForTimeout(1200);
      await twice(p, p.getByText('답변 저장 후 다음'));
      await p.waitForTimeout(900);
      eq((await db(p, 'speakup-opic-v1'))[0].answers.map((a) => a.skipped), [false]);
      await twice(p, p.getByText('무응답으로 이동'));
      await p.waitForTimeout(900);
      eq((await db(p, 'speakup-opic-v1'))[0].answers.map((a) => a.skipped), [false, true]);
      // The button works again afterwards.
      await p.getByText('무응답으로 이동').click();
      await p.waitForTimeout(300);
      eq((await db(p, 'speakup-opic-v1'))[0].answers.length, 3);
    }
  },
  async 'TOEIC one failing answer'(b) {
    const calls = [];
    const p = await open(b, { api: async (u, r) => {
      if (u.pathname !== '/api/english') return;
      const q = r.request().postDataBuffer().toString('latin1').match(/s1q\d+/)[0];
      calls.push(q);
      await r.fulfill(q === 's1q2' ? { status: 422, json: {} } : { json: graded });
      return true;
    } });
    await toeicHome(p);
    const ids = ['s1q1', 's1q2', 's1q3', 's1q4'];
    await db(p, 'speakup-toeic-v1', { id: 'r1', created: Date.now(), mode: 'mock', timed: true, questions: ids, complete: true, reason: '',
      takes: ids.map((q) => ({ id: 't' + q, question: q, elapsed: 5000, bytes: 9 })) }, ids.map((q) => 't' + q));
    await p.goto('about:blank');
    await p.goto(base + 'toeic.html#run=r1&take=1');
    await p.getByRole('button', { name: '분석 계속' }).click();
    await p.waitForTimeout(1200);
    eq(calls, ids);
    eq((await db(p, 'speakup-toeic-v1'))[0].takes.map((t) => !!t.result), [true, false, true, true]);
    await p.getByText('답변 1개를 분석하지 못했습니다').waitFor();
  },
  async 'TOEIC click as the time runs out'(b) {
    const p = await open(b);
    await p.goto(base + 'toeic.html?question=s1q6&timed=true');
    await p.getByRole('button', { name: '연습 시작' }).click();
    const skip = p.getByRole('button', { name: '준비 완료' });
    await p.waitForSelector('body[data-state=prepare]', { timeout: 40000 });
    const box = await skip.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.waitForSelector('body[data-state=answer]');
    await p.waitForTimeout(100);
    await p.mouse.down();
    await p.mouse.up();
    await p.waitForTimeout(900);
    eq(await p.getAttribute('body', 'data-state'), 'answer');
    // A delayed click at the old target must also miss the enabled stop button.
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await p.waitForTimeout(300);
    eq(await p.getAttribute('body', 'data-state'), 'answer');
    await p.getByRole('button', { name: '녹음 종료' }).click();
    await p.waitForSelector('body[data-state=result]');
  },
  async 'TOEIC comparison after analysis'(b) {
    const p = await open(b, { api: async (u, r) => {
      if (u.pathname !== '/api/english') return;
      await new Promise((k) => setTimeout(k, 700));
      await r.fulfill({ json: graded });
      return true;
    } });
    await toeicHome(p);
    await db(p, 'speakup-toeic-v1', { id: 'r1', created: Date.now(), mode: 'drill', timed: true, questions: ['s1q5'], complete: true, reason: '',
      takes: [{ id: 'a', question: 's1q5', elapsed: 5000, bytes: 9 }] }, ['a']);
    await p.goto('about:blank');
    await p.goto(base + 'toeic.html#run=r1&take=0');
    await p.getByRole('button', { name: '분석 계속' }).click();
    await p.getByRole('button', { name: '비교', exact: true }).click();
    await p.waitForTimeout(1400);
    eq((await p.innerText('#data')).includes('전사 없음'), false);
  },
  async 'TOEIC question audio double click'(b) {
    const p = await open(b, { slow: 250 });
    await p.goto(base + 'toeic.html?question=s1q6&timed=true');
    await twice(p, p.getByRole('button', { name: '질문 듣기' }));
    await p.waitForTimeout(1000);
    eq((await p.innerText('#message')).includes('재생할 수 없습니다'), false);
  },
  async 'login expiry while recording'(b) {
    let out = false;
    const p = await open(b, { api: async (u, r) => {
      if (u.pathname !== '/api/auth/me' || !out) return;
      await r.fulfill({ status: 401, json: {} });
      return true;
    } });
    await p.goto(base + 'toeic.html?question=s1q1&timed=false');
    await p.getByRole('button', { name: '녹음 시작' }).click();
    await p.waitForSelector('body[data-state=answer]');
    await p.waitForTimeout(800);
    out = true;
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await p.waitForTimeout(600);
    eq(await p.getAttribute('body', 'data-state'), 'answer');
    await p.getByRole('button', { name: '녹음 종료' }).click();
    await p.waitForSelector('body[data-state=result]');
    eq((await db(p, 'speakup-toeic-v1'))[0].takes.length, 1);
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await p.waitForURL('**/create-project.html**');
  },
  async 'OPIc growth labels and finished mock exam'(b) {
    const p = await open(b);
    await opicHome(p);
    for (const [i, q] of opic.slice(6, 10).entries())
      await db(p, 'speakup-opic-v1', mock({ id: 'x' + i, created: Date.now() - 1e9 + i, mock: false, questions: [{ ...q, reason: '' }], end: '완료',
        answers: [{ id: 'a' + i, elapsed: 4000, created: Date.now() - 1e9 + i, plays: 0, skipped: false }] }));
    await p.goto(base + 'dashboard.html#growth');
    await p.waitForFunction(() => document.querySelectorAll('#group option').length === 4);
    eq(new Set(await p.locator('#group option').allInnerTexts()).size, 4);
    await db(p, 'speakup-opic-v1', mock({ id: 'm2', created: Date.now() - 3 * 864e5 }));
    await p.goto(base + 'home.html');
    await p.getByText('시간이 끝난 모의고사 확인').waitFor();
    await opicHome(p);
    await p.getByText('시간이 끝난 모의고사 확인').waitFor();
  },
  async 'unfinished analysis can be found and dropped'(b) {
    const p = await open(b);
    await p.goto(base + 'home.html');
    await p.evaluate((s) => {
      localStorage.setItem('speakup-pending-analysis:t1:a9', JSON.stringify({ ...s, attempt: 'a9', mode: 'voice', mediaId: 'none', scenario: 'presentation' }));
      localStorage.setItem('speakup-pending-analysis:t1:a1', JSON.stringify({ ...s, mode: 'voice', mediaId: 'none', scenario: 'presentation' }));
    }, session);
    await p.evaluate(([s, r]) => localStorage.setItem('speakup-completed-sessions:t1', JSON.stringify([{ ...s, mode: 'voice', report: r }])), [session, report()]);
    await p.goto(base + 'dashboard.html');
    await p.getByText('분석을 마치지 못한 녹음 1개').click();
    await p.waitForURL('**/loading.html?**attempt=a9**');
    await p.getByRole('button', { name: '이 녹음 지우기' }).click();
    await p.waitForURL('**/dashboard.html');
    await p.waitForTimeout(400);
    eq(await p.getByText('분석을 마치지 못한 녹음').count(), 0);
    eq(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('pending')).length), 1);
  },
  async 'report marks only problems, worst first'(b) {
    const p = await open(b);
    await p.addInitScript(() => {
      window.Chart = class { constructor(_, config) { window.chart = config.data.datasets[1].data; window.labels = config.data.labels; } static defaults = { font: {} }; };
    });
    await p.goto(base + 'home.html');
    const m = (t, impact) => ({ t, impact, axis: 'gaze', quality: 'mistake', title: impact + '점' });
    await p.evaluate(([s, r]) => localStorage.setItem('speakup-completed-sessions:t1', JSON.stringify([{ ...s, mode: 'camera', report: r }])),
      [session, report({ annotated_moments: [m(2, 10), m(11, -12), m(13, -3)], score_timeline: [5, 10, 15, 59.6].map((t) => ({ t, score: 80 })) })]);
    await p.goto(base + 'report.html?session=a1');
    await p.waitForFunction(() => window.chart);
    eq(await p.evaluate(() => window.chart), [null, null, 80, null]);
    eq(await p.evaluate(() => window.labels.at(-1)), '1:00');
  },
  async 'practice keeps its session and goals'(b) {
    let made = 0;
    const p = await open(b, { api: async (u, r) => {
      if (u.pathname === '/api/sessions' && r.request().method() === 'POST') {
        made++;
        await r.fulfill({ json: { session: { ...r.request().postDataJSON(), id: 'new' + made, updated_at: new Date() } } });
        return true;
      }
      if (u.pathname === '/api/sessions') { await r.fulfill({ json: { sessions: [] } }); return true; }
      if (u.pathname === '/api/sessions/new1' || u.pathname === '/api/sessions/kept') {
        await r.fulfill({ json: { user_id: 't1', focus_goals: u.pathname.endsWith('kept') ? ['말 속도', '시선 처리', '표정'] : ['말 속도'] } });
        return true;
      }
      if (u.pathname.endsWith('/messages')) { await r.fulfill({ json: { messages: [] } }); return true; }
    } });
    await p.goto(base + 'practice.html?project=x&type=free&goal=' + encodeURIComponent('말 속도'));
    await p.waitForURL('**sessionId=new1**');
    await p.reload();
    await p.waitForTimeout(700);
    eq(made, 1);
    await p.goto(base + 'practice.html?sessionId=kept&project=x&type=free&goal=' + encodeURIComponent('말 속도'));
    await p.locator('button[data-mode=camera]').waitFor();
    await p.click('button[data-mode=camera]');
    await p.waitForFunction(() => document.querySelectorAll('#focus-inline .mini-pill').length === 3);
  },
};

const b = await launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
// Independent browser contexts: run side by side, a few at a time.
const queue = Object.entries(checks).filter(([name]) => !only.length || only.some((x) => name.includes(x)));
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let next; (next = queue.shift()); ) {
    const [name, run] = next;
    try {
      await run(b);
      console.log('PASS', name);
    } catch (error) {
      console.log('FAIL', name, String(error.message).split('\n').slice(0, 3).join(' '));
      process.exitCode = 1;
    }
  }
}));
await b.close();
