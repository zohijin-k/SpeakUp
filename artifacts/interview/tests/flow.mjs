// The interview screens with every server answer mocked: no server, database, model or device.
// Serves a production build on a made-up address.
//
//   bash artifacts/phase4.3/tests/run.sh artifacts/interview/tests/flow.mjs <build folder> [check ...]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../../phase1.1/tests/silent.mjs';

const dir = path.resolve(process.argv[2]);
const only = process.argv.slice(3);
const base = 'http://localhost:45998/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const made = (n = '') => [
  { question: `인덱스를 추가한 과정을 어떻게 확인했나요?${n}`, source: '조회 시간을 1.8초에서 0.3초로 줄임', basis: 'resume' },
  { question: `공고의 장애 대응 항목과 관련된 경험을 말씀해 주세요.${n}`, source: '장애 대응 경험', basis: 'posting' },
];
const kept = {
  id: 's1', title: '한강배달 백엔드 면접', scenario: 'interview', situation: '한강배달 백엔드 면접', focus_goals: ['말 속도'], updated_at: new Date(),
  interview: { company: '한강배달', role: '백엔드', questions: [{ question: '자기소개를 해 주세요.', source: '', basis: 'common' }, ...made()] },
};

async function open(b, { write, resume, review, story, sessions = [], guest = false } = {}) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['microphone'] });
  const calls = { write: [], review: [], story: [], saved: [], removed: 0 };
  await c.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    const post = r.request().method() === 'POST';
    const json = (json, status = 200) => r.fulfill({ json, status }).catch(() => {});
    if (u.origin + '/' !== base) return r.abort();
    if (u.pathname === '/api/auth/me') return guest ? json({}, 401) : json({ user: { id: 't1', email: 'a@example.test', display_name: 'T' } });
    if (u.pathname === '/api/interview/questions') {
      calls.write.push(r.request().postDataJSON());
      return write ? write(json, calls.write.length) : json({ questions: made(), focus: ['한강 배달 앱 · 주문 관리', '날씨 봇'] });
    }
    if (u.pathname === '/api/interview/review') {
      calls.review.push(r.request().postDataJSON());
      return review(json, calls.review.length);
    }
    if (u.pathname === '/api/interview/story' && story) {
      calls.story.push(r.request().postDataJSON());
      return story(json, calls.story.length);
    }
    if (u.pathname === '/api/interview/resume') return resume(json);
    if (u.pathname === '/api/sessions' && post) {
      calls.saved.push(r.request().postDataJSON());
      return json({ session: { ...calls.saved.at(-1), id: 's1' } });
    }
    if (u.pathname === '/api/sessions') return json({ sessions });
    if (u.pathname.endsWith('/interview')) return calls.removed++, json({ ok: true });
    if (u.pathname.endsWith('/messages')) return json({ messages: [] });
    if (u.pathname === '/api/sessions/s1')
      return json({ user_id: 't1', focus_goals: ['말 속도'], interview: calls.saved.findLast(row => row.interview)?.interview ?? sessions[0]?.interview ?? null });
    if (u.pathname.startsWith('/api/')) return r.abort();
    const f = path.join(dir, decodeURIComponent(u.pathname));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' });
  });
  const p = await c.newPage();
  p.on('pageerror', (e) => (calls.error = e.message));
  p.on('dialog', (d) => d.accept());
  p.setDefaultTimeout(8000);
  return { p, calls };
}
const start = (p) => p.goto(base + 'create-project.html?type=interview');
const texts = (p) => p.locator('#question-list textarea').evaluateAll((x) => x.map((t) => t.value));
const next = (p) => p.click('#start-session');
async function fill(p, resume = '조회 시간을 1.8초에서 0.3초로 줄인 중고거래 앱 백엔드 담당') {
  await start(p);
  await p.fill('#company', '한강배달');
  await p.fill('#role', '백엔드');
  if (resume) await p.fill('#resume', resume);
}
const report = { overall_summary: '요약', accuracy_overall: 80, accuracy_per_axis: [{ axis: 'delivery', score: 80, available: true }], quality_buckets: {},
  score_timeline: [], annotated_moments: [], top_priorities: [], strengths: [], improvements: [], training_prescriptions: [], subtitle_segments: [], evidence_clips: [] };
const answered = (index) => ({ sessionId: 's1', attempt: 'a' + index, project: kept.title, goal: ['말 속도'], type: 'interview', mode: 'voice', source: 'live',
  createdAt: new Date(Date.now() - 1000 + index).toISOString(), report, question: { index, total: 3, text: kept.interview.questions[index].question } });
const said = (index, text) => ({ ...answered(index), report: { ...report, subtitle_segments: [{ start_ms: 0, end_ms: 9000, text }] } });
const checked = { status: 'checked', follow_up: '무엇이 달라졌나요?', follow_id: 'result', mismatch: '', items: [
  { id: 'action', label: '내가 한 행동', found: true, quote: '저는 인덱스를 추가했습니다.', tip: '' },
  { id: 'result', label: '달라진 결과', found: false, quote: '', tip: '무엇이 얼마나 달라졌는지 덧붙여 보세요.' }] };
const seed = (p, sessions) => p.evaluate((s) => localStorage.setItem('speakup-completed-sessions:t1', JSON.stringify(s)), sessions);
const readSaved = p => p.evaluate(() => JSON.parse(localStorage.getItem('speakup-completed-sessions:t1')));
function gate() {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  return { wait, release };
}

const checks = {
  async 'draft survives unavailable account lookup but not logout or an account change'(b) {
    const { p } = await open(b, { sessions: [kept] });
    const url = base + 'report.html?session=a1';
    const field = p.locator('#answer-card textarea');
    const drafts = () => p.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('speakup-answer-draft:')).length);
    await p.goto(base + 'home.html');
    await seed(p, [{ ...answered(1), answer: { text: '원본', review: checked } }]);
    await p.goto(url);
    await p.click('#answer-card summary');
    await field.fill('임시 답변');
    let status = 200;
    await p.route('**/api/auth/me', r => status === 200 ? r.fallback() : status === 0 ? r.abort() :
      r.fulfill(status === 'other' ? { json: { user: { id: 't2' } } } : { status, json: {} }));
    for (status of [503, 0, 401]) {
      await p.reload();
      await p.waitForURL('**/create-project.html**');
      await p.waitForSelector('#login-btn:enabled');
      const signedOut = status === 401;
      assert.equal(await drafts(), signedOut ? 0 : 1);
      status = 200;
      await p.goto(url);
      await p.waitForSelector('#answer-card:not([hidden])');
      assert.equal(await field.inputValue(), signedOut ? '원본' : '임시 답변');
    }
    await p.click('#answer-card summary');
    await field.fill('다른 계정에서는 삭제');
    assert.equal(await drafts(), 1);
    status = 'other';
    await p.goto(base + 'home.html');
    await p.waitForSelector('#recent-practice[aria-busy=false]');
    assert.equal(await drafts(), 0);
  },
  async 'login and signup follow the last guest menu through the focus step'(b) {
    const { p } = await open(b, { guest: true });
    for (const auth of ['login', 'signup']) {
      await p.route('**/api/auth/' + auth, r => r.fulfill({ json: { user: { id: 't1' } } }));
      for (const [from, to] of [['presentation', 'interview'], ['free', 'interview'], ['interview', 'free'], ['interview', 'presentation']]) {
        await p.goto(base + 'create-project.html?type=' + from);
        await p.waitForSelector('#login-btn:enabled');
        if (auth === 'signup') await p.click('#signup-btn');
        await p.fill('#email', 'guest@example.test');
        await p.fill('#password', 'qa-only');
        await p.click('#sections a[href$="type=' + to + '"]');
        await p.click(auth === 'login' ? '#login-btn' : '#signup-submit');
        await p.waitForSelector('.session-choice:not([hidden])');
        const interview = to === 'interview';
        assert.equal(await p.isVisible('#role'), interview);
        assert.equal(await p.isVisible('#project-name'), !interview);
        await p.fill(interview ? '#role' : '#project-name', '연습');
        await next(p);
        if (interview) {
          await p.waitForSelector('#question-list textarea');
          await next(p);
        }
        await p.waitForSelector('#focus-chip-group');
        assert.equal(await p.innerText('#start-session'), '세션 시작');
      }
    }
  },
  async 'double start saves once and a failed save reuses its key until the setup changes'(b) {
    for (const type of ['presentation', 'interview']) {
      const { p } = await open(b);
      const hold = gate();
      const keys = [];
      await p.route('**/api/sessions', async r => {
        if (r.request().method() !== 'POST') return r.fallback();
        keys.push(r.request().headers()['idempotency-key']);
        if (keys.length === 1) {
          await hold.wait;
          return r.abort();
        }
        if (keys.length === 2) return r.fulfill({ status: 503, json: { detail: 'busy' } });
        return r.fallback();
      });
      await p.goto(base + 'create-project.html?type=' + type);
      await p.fill(type === 'interview' ? '#role' : '#project-name', '연습');
      await next(p);
      if (type === 'interview') await next(p);
      await p.click('#focus-chip-group label');
      await p.locator('#start-session').dblclick();
      await p.waitForSelector('#start-session:disabled');
      assert.equal(await p.isDisabled('#prev-step'), true);
      hold.release();
      await p.waitForSelector('#start-session:enabled');
      assert.equal(keys.length, 1);
      assert.ok(keys[0]);
      await next(p);
      await p.getByText('busy', { exact: true }).waitFor();
      assert.equal(keys[0], keys[1]);
      await p.locator('#focus-chip-group label').nth(1).click();
      await next(p);
      await p.waitForURL('**/practice.html**');
      assert.equal(keys.length, 3);
      assert.notEqual(keys[1], keys[2]);
    }
  },
  async 'bad aggregate metrics leave other measurements, history and raw records intact'(b) {
    const { p, calls } = await open(b, { sessions: [kept] });
    const rows = [answered(1), { ...answered(0), goal: ['말 속도', '필러 표현'],
      answer: { text: '답변', review: checked },
      events: [{ kind: 'aggregate', t_end: 20, metrics: { avg_wpm: 120, filler_per_min: 'bad' } }] }];
    await p.goto(base + 'home.html');
    await seed(p, rows);
    await p.reload();
    await p.waitForSelector('#recent-practice a[href*="session=a1"]');
    await p.waitForSelector('#recent-practice a[href*="session=a0"]');
    await p.goto(base + 'dashboard.html');
    await p.waitForSelector('#open[href*="session=a1"]');
    await p.goto(base + 'report.html?session=a0');
    await p.waitForSelector('.focus-analysis-score', { state: 'attached' });
    assert.deepEqual(await p.locator('.focus-analysis-score').allTextContents(), ['120어절/분', '—']);
    assert.deepEqual(await readSaved(p), rows);
    assert.equal(calls.error, undefined);
  },
  async 'quota failure keeps previous answer and allows saving the edit again'(b) {
    const { p } = await open(b, { sessions: [kept], review: json => json(checked) });
    await p.goto(base + 'home.html');
    const row = { ...answered(1), answer: { text: '첫 답변', review: checked } };
    await seed(p, [row]);
    await p.goto(base + 'report.html?session=a1');
    await p.click('#answer-card summary');
    await p.evaluate(() => {
      // Fill this disposable origin to its real browser limit.
      for (let n = 1024 * 1024; n >= 8; n = Math.floor(n / 2)) {
        try {
          for (let i = 0; i < 12; i++) localStorage.setItem('filler', (localStorage.getItem('filler') || '') + 'x'.repeat(n));
        }
        catch (e) { if (e.name !== 'QuotaExceededError') throw e; }
      }
    });
    const edit = '저는 인덱스를 추가했습니다.'.repeat(40);
    await p.fill('#answer-card textarea', edit);
    await p.click('#answer-again');
    await p.getByText('분석 결과를 저장하지 못했어요.', { exact: false }).waitFor();
    assert.deepEqual(await readSaved(p), [row]);
    await p.evaluate(() => localStorage.removeItem('filler'));
    await p.click('#answer-again');
    await p.waitForSelector('.answer-body q');
    assert.equal((await readSaved(p))[0].answer.text, edit);
  },
  async 'erasure clears draft and ignores delayed reply'(b) {
    const hold = gate();
    const { p } = await open(b, { sessions: [kept], review: async json => { await hold.wait; return json(checked); } });
    await p.goto(base + 'home.html');
    await seed(p, [said(1, '인덱스를 추가했습니다.')]);
    await Promise.all([p.waitForRequest('**/api/interview/review'), p.goto(base + 'report.html?session=a1')]);
    await p.click('#answer-card summary');
    await p.fill('#answer-card textarea', '임시 답변');
    const setup = await p.context().newPage();
    await setup.goto(base + 'create-project.html?type=interview&mode=existing');
    setup.on('dialog', d => d.accept());
    await setup.click('#forget-questions');
    await setup.locator('#forget-questions').waitFor({state:'hidden'});
    hold.release();
    await p.waitForFunction(() => document.querySelector('#answer-card')?.hidden);
    assert.equal(await p.evaluate(() => JSON.stringify(sessionStorage).includes('임시 답변')), false);
    const [saved] = await readSaved(p);
    assert.ok(!saved.answer && !saved.question);
  },
  async 'draft survives delayed review, reversed replies, reload and undo'(b) {
    const first = gate(), second = gate();
    const { p, calls } = await open(b, { sessions: [kept], review: async (json, n) => {
      if (n === 1) await first.wait;
      if (n === 2) await second.wait;
      return json({ ...checked, items: [{ ...checked.items[0], quote: calls.review[n - 1].answer }] });
    } });
    const original = '저는 인덱스를 추가했습니다.';
    const edit = '저는 데이터를 정리했습니다.';
    const final = '결과를 팀에 공유했습니다.';
    await p.goto(base + 'home.html');
    await seed(p, [said(1, original)]);
    const sent = () => p.waitForRequest('**/api/interview/review');
    await Promise.all([sent(), p.goto(base + 'report.html?session=a1')]);
    await p.click('#answer-card summary');
    const field = p.locator('#answer-card textarea');
    await field.fill(edit);
    const reply = p.waitForResponse('**/api/interview/review');
    first.release();
    await reply;
    await p.getByText('수정한 내용은 아직', { exact: false }).waitFor();
    assert.equal(await p.locator('.answer-body q,.answer-body .follow').count(), 0);
    await p.reload();
    await field.waitFor();
    assert.equal(await field.inputValue(), edit);
    await Promise.all([sent(), p.click('#answer-again')]);
    await field.fill(final);
    await p.click('#answer-again');
    await p.locator('.answer-body q', { hasText: final }).waitFor();
    const late = p.waitForResponse('**/api/interview/review');
    second.release();
    await late;
    await field.fill(edit);
    await field.fill(final);
    await p.locator('.answer-body q', { hasText: final }).waitFor();
    assert.equal((await readSaved(p))[0].answer.text, final);
    assert.equal(calls.review.length, 3);
    assert.equal(calls.error, undefined);
  },
  async 'mixed, wrapped and unreadable history preserve usable reports'(b) {
    const { p, calls } = await open(b, { sessions: [kept], review: json => json(checked) });
    const good = { ...answered(1), answer: { text: '답변', review: checked } };
    await p.goto(base + 'home.html');
    for (const data of [{ version: 2, items: [good] }, [null, good, { ...good, report: {} }]]) {
      await seed(p, data);
      await p.goto(base + 'report.html?session=a1');
      await p.waitForSelector('#answer-card q');
      assert.deepEqual(await readSaved(p), data);
      assert.equal(calls.error, undefined);
    }
    await p.goto(base + 'dashboard.html');
    await p.getByText('일부 기록을 불러오지 못했습니다.').waitFor();
    await p.locator('#open[href*="session=a1"]').waitFor();
    await p.goto(base + 'profile.html');
    await p.click('[data-panel=media]');
    await p.click('#history-info');
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#export-history')]);
    const exported = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    assert.deepEqual(exported.sessions, [good]);
    assert.equal(exported.rejected.length, 2);
    await p.click('#clean-history');
    assert.deepEqual(await readSaved(p), [good]);
    for (const raw of ['{', '{}']) {
      await p.evaluate(v => localStorage.setItem('speakup-completed-sessions:t1', v), raw);
      await p.goto(base + 'report.html?session=a1');
      await p.waitForSelector('.empty-report a');
      assert.equal(await p.evaluate(() => localStorage.getItem('speakup-completed-sessions:t1')), raw);
      assert.equal(calls.error, undefined);
    }
  },
  async 'PDF cancel and replacement ignore late text'(b) {
    const a = gate(), b2 = gate();
    let count = 0;
    const { p } = await open(b, { resume: async json => {
      const i = ++count;
      if (i === 1) await a.wait;
      if (i === 2) await b2.wait;
      return json({ text: '파일 ' + i, pages: 1, trimmed: false });
    } });
    await fill(p, '기존 내용');
    const choose = () => Promise.all([p.waitForRequest('**/api/interview/resume'),
      p.setInputFiles('#resume-pdf', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-') })]);
    await choose();
    await p.click('#resume-cancel');
    assert.equal(await p.inputValue('#resume'), '기존 내용');
    await p.fill('#resume', '직접 입력');
    a.release();
    await p.waitForSelector('#start-session:enabled');
    assert.equal(await p.inputValue('#resume'), '직접 입력');
    await choose();
    await choose();
    await p.waitForSelector('#start-session:enabled');
    b2.release();
    assert.equal(await p.inputValue('#resume'), '파일 3');
    await next(p);
    await p.waitForSelector('#question-list li');
  },
  async 'report saved before mock review and recoverable on reload'(b) {
    const blocked = gate();
    const { p, calls } = await open(b, { sessions: [kept], review: async (json, n) => {
      if (n === 1) await blocked.wait;
      return json(checked);
    } });
    await p.goto(base + 'home.html');
    await p.evaluate(async row => {
      const db = await new Promise(resolve => {
        const request = indexedDB.open('speakup-media:t1', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('pending-media', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction('pending-media', 'readwrite');
      tx.objectStore('pending-media').put({ id: 'mic', filename: 'a.webm', mimeType: 'audio/webm',
        blob: new Blob(['test'], { type: 'audio/webm' }), binding: { mode: 'voice', attempt: row.attempt, kind: 'audio' } });
      await new Promise(resolve => { tx.oncomplete = resolve; });
      db.close();
      localStorage.setItem('speakup-pending-analysis:t1:a1', JSON.stringify({ ...row,
        mediaId: 'mic', stages: { ai: { status: 'complete' } }, mock: { id: 'test', minutes: 10, seconds: 5, end: false } }));
    }, said(1, '저는 인덱스를 추가했습니다.'));
    await Promise.all([p.waitForRequest('**/api/interview/review'), p.goto(base + 'loading.html?session=s1&attempt=a1')]);
    await p.getByText('전달력 리포트 먼저 보기').waitFor();
    assert.equal((await readSaved(p))[0].mediaId, 'mic');
    await p.reload({waitUntil: 'commit'});
    await p.waitForURL('**/report.html?session=a1');
    blocked.release();
    await p.waitForSelector('.answer-body q');
    assert.equal((await readSaved(p)).length, 1);
    assert.equal(calls.error, undefined);
  },
  async 'home prioritizes speaking and matches review samples to the selected purpose'(b) {
    const { p, calls } = await open(b, { guest: true });
    await p.goto(base + 'home.html');
    await p.waitForSelector('#inline-guide .guide');
    const order = ['AI 면접', '자유 말하기', '발표', '토익스피킹', '오픽'];
    assert.deepEqual(await p.locator('#sections a').allTextContents(), [...order, '학습 기록']);
    assert.deepEqual(await p.locator('#purpose button').evaluateAll(bs => bs.map(btn => btn.firstChild.textContent)), order);
    assert.equal(await p.getAttribute('#purpose [aria-pressed=true]', 'data-kind'), 'interview');
    assert.equal(await p.getAttribute('.intro .btn-primary', 'href'), 'create-project.html?type=interview');
    for (const [selector, lang, phrase] of [
      ['data-kind=interview', 'ko', '팀원'],
      ['data-purpose=opic', 'en', 'went'],
      ['data-kind=presentation', 'ko', '설문'],
      ['data-purpose=toeic', 'en', 'laptop'],
      ['data-kind=free', 'ko', '주말'],
    ]) {
      await p.click('[' + selector + ']');
      await p.click('#next');
      await p.click('#next');
      await p.waitForSelector('#sample');
      assert.equal(await p.locator('#sample p[lang=' + lang + ']').count(), 2);
      assert.ok((await p.innerText('#sample-after')).includes(phrase));
      if (lang === 'ko') assert.doesNotMatch(await p.innerText('#sample'), /[a-z]/i);
      await p.click('#back');
      await p.click('#back');
    }
    assert.equal(calls.error, undefined);
    const { p: home } = await open(b);
    await home.goto(base + 'home.html#guide');
    await home.waitForSelector('dialog[open]');
    await home.click('#next');
    await home.click('#next');
    assert.equal(await home.locator('#sample p[lang=ko]').count(), 2);
    await home.click('#skip');
    await home.waitForSelector('#recent-practice[aria-busy=false]');
    assert.equal(await home.getAttribute('#home-action', 'href'), 'create-project.html?type=interview');
    await home.evaluate(() => localStorage.setItem('speakup-exam:t1', '오픽'));
    await home.reload();
    await home.waitForSelector('#recent-practice[aria-busy=false]');
    assert.equal(await home.getAttribute('#home-action', 'href'), 'english.html?exam=opic');
  },
  async 'resume to saved questions'(b) {
    const { p, calls } = await open(b);
    await start(p);
    await next(p);
    assert.match(await p.innerText('#wizard-error'), /직무/);
    await fill(p);
    await p.press('#role', 'Enter');
    await p.locator('#question-list li').nth(3).waitFor();
    await p.getByText('가까운 순서로 한강 배달 앱, 날씨 봇에 대해').waitFor();
    // An unticked question is not saved, an edited one is saved as edited.
    await p.locator('#question-list input').nth(1).uncheck();
    await p.locator('#question-list textarea').nth(2).fill('고친 질문입니다.');
    await p.click('#question-add');
    await next(p);
    await p.locator('#focus-all').check();
    await next(p);
    await p.waitForURL('**/practice.html**');
    const [saved] = calls.saved;
    assert.equal(saved.scenario, 'interview');
    assert.equal(saved.title, 'AI 면접');
    assert.equal(saved.interview.questions[1].basis, 'common');
    assert.equal(saved.interview.questions[1].source, '');
    assert.ok(!decodeURIComponent(p.url()).includes('한강배달'));
    assert.deepEqual(saved.interview.questions.map((q) => q.question), ['1분 동안 자기소개를 해 주세요.', '고친 질문입니다.', made()[1].question]);
    // The résumé itself is neither stored nor put in an address or the browser.
    assert.ok(!JSON.stringify(saved).includes('중고거래'));
    assert.ok(!decodeURIComponent(p.url()).includes('중고거래'));
    assert.ok(!(await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('중고거래'));
  },
  async 'without a resume no model is asked'(b) {
    const { p, calls } = await open(b);
    await fill(p, '');
    await next(p);
    await p.locator('#question-list li').nth(5).waitFor();
    assert.equal((await texts(p))[1], '한강배달 백엔드 직무에 지원한 이유를 말씀해 주세요.');
    assert.equal(calls.write.length, 0);
    assert.equal(await p.locator('#question-again').isVisible(), false);
    for (const box of await p.locator('#question-list input').all()) await box.uncheck();
    await next(p);
    assert.match(await p.innerText('#wizard-error'), /하나 이상/);
  },
  async 'cancel, failure and writing again'(b) {
    const { p, calls } = await open(b, { write: async (json, n) => {
      if (n === 1) await new Promise((r) => setTimeout(r, 1500));
      if (n === 2) return json({ detail: 'model timeout' }, 504);
      if (n === 4) return json({ detail: 'x' }, 502);
      return json({ questions: made(' ' + n) });
    } });
    await fill(p);
    await next(p);
    await p.getByRole('button', { name: '취소' }).click();
    await p.getByRole('button', { name: '다음', exact: true }).waitFor();
    assert.equal(await p.inputValue('#role'), '백엔드');
    await next(p);
    await p.getByText('자주 나오는 질문만 준비했어요').waitFor();
    assert.equal((await texts(p)).length, 6);
    await p.locator('#question-list textarea').first().fill('내가 고친 자기소개');
    await p.click('#question-again');
    await p.waitForFunction(() => document.querySelectorAll('#question-list li').length === 8);
    const before = await texts(p);
    assert.equal(before[0], '내가 고친 자기소개');
    await p.click('#question-again');
    await p.getByText('지금 질문은 그대로 있어요').waitFor();
    assert.deepEqual(await texts(p), before);
    assert.deepEqual(calls.write.map((c) => c.round), [0, 0, 1, 2]);
    // Going back without a change keeps the list.
    await p.click('#prev-step');
    await next(p);
    await p.locator('#question-list li').nth(7).waitFor();
    assert.equal(calls.write.length, 4);
    assert.deepEqual(await texts(p), before);
  },
  async 'pdf text can be checked before use'(b) {
    let n = 0;
    const { p } = await open(b, { resume: (json) => (n++ ? json({ detail: '스캔한 이미지 PDF라면' }, 422) : json({ text: '읽은 이력서', pages: 2, trimmed: false })) });
    await start(p);
    const file = { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-') };
    await p.setInputFiles('#resume-pdf', file);
    await p.getByText('2쪽을 가져왔어요').waitFor();
    assert.equal(await p.inputValue('#resume'), '읽은 이력서');
    await p.setInputFiles('#resume-pdf', file);
    await p.getByText('스캔한 이미지').waitFor();
    assert.equal(await p.inputValue('#resume'), '읽은 이력서');
  },
  async 'one question at a time'(b) {
    const { p, calls } = await open(b, { sessions: [kept] });
    await p.goto(base + 'home.html');
    await seed(p, [answered(0)]);
    await p.goto(base + 'practice.html?sessionId=s1&type=interview&project=x');
    await p.getByText('질문 2/3').waitFor();
    await p.getByRole('button', { name: '이전 질문' }).click();
    await p.getByText('질문 1/3 · 답변함').waitFor();
    assert.ok(await p.getByRole('button', { name: '이전 질문' }).isDisabled());
    await p.getByRole('button', { name: '다음 질문' }).click();
    await p.getByRole('button', { name: '다음 질문' }).click();
    await p.reload();
    await p.getByText('질문 3/3').waitFor();
    // An ordinary session has no card, and a wrong number in the address does no harm.
    await p.goto(base + 'practice.html?sessionId=s1&type=interview&project=x&q=99');
    await p.getByText('질문 2/3').waitFor();
    assert.equal(calls.error, undefined);
  },
  async 'report leads to the next question, records name it'(b) {
    const { p } = await open(b, { sessions: [kept] });
    await p.goto(base + 'home.html');
    await seed(p, [answered(2), answered(0)]);
    await p.goto(base + 'report.html?session=a0');
    await p.getByText('질문 1/3 · 자기소개를 해 주세요.').waitFor();
    assert.equal(new URL(await p.locator('#next-question').evaluate((a) => a.href)).searchParams.get('q'), '1');
    assert.equal(new URL(await p.locator('#retry-link').evaluate((a) => a.href)).searchParams.get('q'), '0');
    await p.goto(base + 'report.html?session=a2');
    await p.getByText('질문 3/3').waitFor();
    assert.equal(await p.locator('#next-question').isVisible(), false);
    await p.goto(base + 'dashboard.html');
    await p.getByText('자기소개를 해 주세요.').locator('visible=true').first().waitFor();
    // The growth group holds both questions, so its name must not be one of them.
    assert.deepEqual(await p.locator('#group option').allInnerTexts(), ['AI 면접 · 음성 · 2회']);
  },
  async 'answer content with the learner\'s own words'(b) {
    const { p, calls } = await open(b, { sessions: [kept], review: (json, n) => (n === 3 ? json({ detail: 'busy' }, 503) : json(checked)) });
    await p.goto(base + 'home.html');
    await seed(p, [said(1, '저는 인덱스를 추가했습니다.')]);
    await p.goto(base + 'report.html?session=a1');
    const card = p.locator('#answer-card');
    await card.locator('q', { hasText: '저는 인덱스를 추가했습니다.' }).waitFor();
    assert.ok(await card.getByText('점수에는 들어가지 않아요').isVisible());
    assert.equal(await card.locator('li.found').count(), 1);
    assert.ok(await card.getByText('무엇이 얼마나 달라졌는지').isVisible());
    const { question, source, basis, focus, answer } = calls.review[0];
    assert.deepEqual([question, source, basis, focus, answer], [made()[0].question, made()[0].source, 'resume', '', '저는 인덱스를 추가했습니다.']);
    // The result is kept, so opening the report again asks nothing.
    await p.reload();
    await card.locator('q').waitFor();
    assert.equal(calls.review.length, 1);
    // A corrected transcript is checked again and kept. A failure says so and keeps the last result.
    await card.locator('summary').click();
    await card.locator('textarea').fill('저는 색인을 추가했습니다.');
    await card.locator('#answer-again').click();
    await p.waitForFunction(() => localStorage.getItem('speakup-completed-sessions:t1').includes('색인'));
    assert.equal(calls.review[1].answer, '저는 색인을 추가했습니다.');
    const dashboard = await p.context().newPage();
    await dashboard.goto(base + 'dashboard.html');
    await dashboard.locator('#preview').getByText('저는 색인을 추가했습니다.').waitFor({ timeout: 8000 });
    await dashboard.close();
    await card.locator('#answer-again:enabled').click();
    await card.getByText('확인하지 못했어요').waitFor();
    await p.reload();
    await card.locator('q').waitFor();
    assert.equal(await card.locator('textarea').inputValue(), '저는 색인을 추가했습니다.');
    assert.equal(calls.error, undefined);
  },
  async 'free talk and presentation content without a question'(b) {
    const text = '어제 한강에 갔어요. 버스를 잘못 타서 늦었어요.';
    const result = { status: 'checked', follow_up: '그때 어떤 기분이 들었나요?', follow_id: 'feeling', mismatch: '', items: [
      { id: 'event', label: '있었던 일', found: true, quote: '어제 한강에 갔어요.', tip: '' },
      { id: 'feeling', label: '느낌이나 생각', found: false, quote: '', tip: '그때 어떤 기분이었는지 덧붙여 보세요.' }] };
    const { p, calls } = await open(b, { story: (json, n) => (n === 2 ? json({ detail: 'busy' }, 503) : json(result)), review: json => json(checked) });
    const row = (attempt, type, text) => ({ ...said(1, text), sessionId: 's-' + attempt, attempt, type, project: '오늘 있었던 일', question: undefined });
    const long = '가'.repeat(5000) + ' ' + '나'.repeat(5000) + ' 끝입니다.';
    await p.goto(base + 'home.html');
    await seed(p, [row('f1', 'free', text), row('p1', 'presentation', long), row('i1', 'interview', text)]);
    const card = p.locator('#answer-card');
    await p.goto(base + 'report.html?session=f1');
    await card.locator('q', { hasText: '어제 한강에 갔어요.' }).waitFor();
    assert.deepEqual(calls.story, [{ kind: 'free', text }]);
    assert.equal(await card.locator('h2').textContent(), '이야기 내용');
    assert.ok(await card.getByText('표현에 따라 놓칠 수도 있어요').isVisible());
    const link = new URL(await card.getByRole('link', { name: '다시 말하기' }).getAttribute('href'), base);
    assert.deepEqual([link.pathname, link.searchParams.get('sessionId'), link.searchParams.get('type')], ['/practice.html', 's-f1', 'free']);
    // Kept with the report. A failure keeps the corrected text and the last result.
    await p.reload();
    await card.locator('q').waitFor();
    assert.equal(calls.story.length, 1);
    await card.locator('summary').click();
    await card.locator('textarea').fill('어제 한강에 갔어요. 즐거웠어요.');
    await card.locator('#answer-again').click();
    await card.getByText('이야기 내용을 확인하지 못했어요').waitFor();
    await card.locator('#answer-again:enabled').click();
    await p.waitForFunction(() => localStorage.getItem('speakup-completed-sessions:t1').includes('즐거웠어요'));
    // Both ends of a very long talk are checked, and the card says so.
    await p.goto(base + 'report.html?session=p1');
    await card.getByText('앞부분과 끝부분만 확인했어요').waitFor();
    assert.equal(await card.locator('h2').textContent(), '발표 내용');
    const sent = calls.story.at(-1);
    assert.ok(sent.kind === 'presentation' && sent.text.length <= 6000 && sent.text.startsWith('가') && sent.text.endsWith('끝입니다.'));
    // An interview whose question was erased is not checked as a story.
    await p.goto(base + 'report.html?session=i1');
    await p.waitForSelector('#ai-summary:has-text("요약")');
    assert.ok(await card.isHidden());
    assert.equal(calls.story.length, 4);
    assert.equal(calls.review.length, 0);
    assert.equal(calls.error, undefined);
  },
  async 'follow-up question'(b) {
    const { p, calls } = await open(b, { sessions: [kept], review: (json) => json({ ...checked, follow_up: '', follow_id: '' }) });
    await p.goto(base + 'home.html');
    const parent = { ...said(1, '저는 인덱스를 추가했습니다.'), answer: { text: '저는 인덱스를 추가했습니다.', review: checked } };
    const follow = { id: 'result', from: 'a1', base: made()[0].question };
    const child = { ...said(1, '응답이 빨라졌습니다.'), attempt: 'c1', question: { index: 1, total: 3, text: checked.follow_up, follow } };
    await seed(p, [parent, child]);
    await p.goto(base + 'report.html?session=a1');
    await p.getByRole('link', { name: '꼬리 질문에 답하기' }).click();
    await p.getByText('질문 2/3 · 꼬리 질문').waitFor();
    assert.equal(await p.innerText('#question-text'), checked.follow_up);
    assert.ok((await p.innerText('#question-source')).includes(made()[0].question));
    // Another question leaves the follow-up, also after coming back.
    await p.getByRole('button', { name: '다음 질문' }).click();
    await p.getByText('질문 3/3').waitFor();
    await p.getByRole('button', { name: '이전 질문' }).click();
    assert.equal(await p.innerText('#question-text'), made()[0].question);
    assert.equal(new URL(p.url()).searchParams.get('follow'), null);
    // The answer to a follow-up is checked for what it asked, and leads to no further one.
    await p.goto(base + 'report.html?session=c1');
    await p.locator('#answer-card q').waitFor();
    assert.equal(calls.review[0].focus, 'result');
    assert.ok(calls.review[0].question.startsWith(made()[0].question) && calls.review[0].question.endsWith(checked.follow_up));
    assert.equal(await p.getByRole('link', { name: '꼬리 질문에 답하기' }).count(), 0);
    assert.equal(new URL(await p.locator('#retry-link').evaluate((a) => a.href)).searchParams.get('follow'), 'c1');
    // An address that names an unknown answer shows the ordinary question.
    await p.goto(base + 'practice.html?sessionId=s1&type=interview&project=x&q=1&follow=nothing');
    await p.getByText('질문 2/3').waitFor();
    assert.equal(await p.innerText('#question-text'), made()[0].question);
    assert.equal(calls.error, undefined);
  },
  async 'questions can be erased'(b) {
    const { p, calls } = await open(b, { sessions: [structuredClone(kept)] });
    await p.goto(base + 'home.html');
    await seed(p, [{ ...answered(1), answer: { text: '인덱스를 추가했습니다.', review: checked } }]);
    await p.goto(base + 'create-project.html?type=interview&mode=existing');
    await p.click('#forget-questions');
    await p.locator('#forget-questions').waitFor({ state: 'hidden' });
    assert.equal(calls.removed, 1);
    const left = await p.evaluate(() => localStorage.getItem('speakup-completed-sessions:t1'));
    assert.ok(left.includes('"a1"') && !left.includes('인덱스') && !left.includes('한강배달'));
  },
  async 'posting alone, explicit evidence retention'(b) {
    const { p, calls } = await open(b, { write: json => json({ questions: [made()[1]] }) });
    await fill(p, '');
    await p.locator('summary', { hasText: '채용 공고' }).click();
    await p.fill('#posting', '장애 대응 경험');
    await next(p);
    await p.locator('#question-list li').nth(2).waitFor();
    assert.equal(calls.write[0].resume, '');
    await p.locator('#question-list textarea').last().fill('장애 대응 경험은 있나요?');
    await p.getByText('기존 근거 유지').click();
    await next(p);
    await p.locator('#focus-all').check();
    await next(p);
    await p.waitForURL('**/practice.html**');
    assert.equal(calls.saved[0].interview.questions[2].source, '장애 대응 경험');
  },
  async 'practice comparison and timed summary'(b) {
    const {p} = await open(b, {sessions: [kept]});
    const first = {...said(1, '처음 답변입니다.'), attempt: 'before', createdAt: new Date(Date.now()-10000).toISOString(),
      answer: {text:'처음 답변입니다.',review:checked}};
    const second = {...said(1,'새 답변입니다.'), mock:{id:'practice',minutes:10,seconds:15,end:true},
      answer:{text:'새 답변입니다.',review:{...checked,items:[checked.items[0],{...checked.items[1],found:true,quote:'시간이 줄었습니다.'}]}}};
    await p.goto(base+'home.html');
    await seed(p,[first,second]);
    await p.goto(base+'report.html?session=a1');
    await p.getByText('실전 모의면접 종합 리포트').waitFor();
    await p.getByText('달라진 결과 · 미확인 → 확인').waitFor();
    assert.ok((await p.innerText('.answer-comparison')).includes('처음 답변입니다.'));
    assert.equal(await p.getByText('모의면접 이어서 하기').count(),0);
  },
  async 'mock setup, duration, devices and hidden hints'(b) {
    const {p,calls}=await open(b);
    const three = [];
    p.on('request', request => {
      if (request.url().includes('/three.module-')) three.push(request.url());
    });
    await p.goto(base + 'home.html');
    await p.waitForSelector('#recent-practice[aria-busy=false]');
    for(const minutes of [10,20,30]) {
      await fill(p);
      await p.selectOption('#mock-duration',String(minutes));
      await next(p);
      await p.locator('#question-list li').nth(5).waitFor();
      await next(p);
      await p.locator('#focus-all').check();
      await next(p);
      await p.waitForURL('**/practice.html**');
      await p.locator('body.mock-interview').waitFor();
      assert.equal(new URL(p.url()).searchParams.get('minutes'),String(minutes));
      assert.equal(await p.innerText('#mock-left'),'전체 남은 시간 '+minutes+':00');
      assert.equal(await p.locator('#question-card button:visible,#live-hud:visible').count(),0);
      assert.equal(calls.saved.at(-1).interview.questions[2].basis,'posting');
      await p.click('button[data-mode=voice]:enabled');
      await p.waitForSelector('#btn-start:enabled');
      assert.equal(await p.locator('#live-hud').isVisible(),false);
      assert.ok(await p.locator('#mock-end').isVisible());
    }
    assert.deepEqual(three, [], 'home and voice practice do not require the avatar renderer');
  },
  async 'mock resume, time reserve and natural finish'(b) {
    const {p} = await open(b,{sessions:[kept]});
    await p.goto(base+'home.html');
    const rows = [0,1,2].map(i => ({...answered(i),
      mock:{id:'full',minutes:10,seconds:190,end:false},
      answer:{text:'답변',review:{...checked,follow_id:'',follow_up:''}}}));
    // A follow-up would leave too little time to move to the next question.
    rows[0].mock.seconds=381;
    rows[1].answer.review=checked;
    await seed(p,rows.slice(0,2));
    await p.reload();
    await p.locator('#home-action',{hasText:'모의면접 이어서 하기'}).waitFor();
    assert.equal(new URL(await p.locator('#home-action').evaluate(el=>el.href)).searchParams.get('mock'),'full');
    await p.goto(base+'create-project.html?type=interview&mode=existing');
    await p.getByRole('button',{name:'진행 중인 모의면접 이어서 하기'}).waitFor();
    assert.equal(await p.innerText('#start-session'),'진행 중인 모의면접 이어서 하기');
    await next(p);
    await p.waitForSelector('#btn-start:enabled');
    assert.equal(await p.innerText('#question-text'),kept.interview.questions[2].question);
    assert.equal(await p.innerText('#mock-left'),'전체 남은 시간 00:29');
    rows[2].mock.seconds=20;
    await seed(p,rows);
    await p.setViewportSize({width:390,height:844});
    await p.goto(base+'report.html?session=a2');
    await p.getByText('실전 모의면접 종합 리포트').waitFor();
    assert.match(await p.innerText('.mock-summary'),/답변 3\/3개.*09:51/);
    assert.equal(await p.locator('#next-question:visible').count(),0);
    assert.equal(await p.locator('.mock-summary .link').count(),3);
    await p.locator('.mock-summary .link').last().click();
    await p.waitForURL('**/practice.html**');
    assert.equal(new URL(p.url()).searchParams.has('mock'),false);
    assert.equal(new URL(p.url()).searchParams.get('q'),'2');
  },
  async 'same follow-up for separate questions stays separate'(b) {
    const {p} = await open(b,{sessions:[kept]});
    await p.goto(base+'home.html');
    await seed(p,[1,2].map(i => ({...answered(i),answer:{text:'보충 답변',review:{...checked,follow_up:''}},
      question:{index:i,total:3,text:checked.follow_up,follow:{from:'x'+i,base:kept.interview.questions[i].question,id:'result'}}})));
    await p.goto(base+'report.html?session=a2');
    await p.waitForSelector('#answer-card .answer-body li');
    assert.equal(await p.locator('.answer-comparison').count(),0);
  },
  async 'old follow-up replay keeps the original text and purpose after a correction'(b) {
    const revised = { ...checked, follow_id: 'method', follow_up: '캐시를 어떻게 갱신하시겠어요?' };
    const {p} = await open(b,{sessions:[kept],review:json=>json(revised)});
    await p.goto(base+'home.html');
    const parent = {...said(1,'인덱스를 추가했습니다.'), answer:{text:'인덱스를 추가했습니다.',review:checked}};
    const child = {...said(1,'더 빨라졌습니다.'),attempt:'c1',
      question:{index:1,total:3,text:checked.follow_up,follow:{id:'result',from:'a1',base:made()[0].question}},
      answer:{text:'더 빨라졌습니다.',review:{...checked,follow_up:'',follow_id:''}}};
    await seed(p,[parent,child]);
    await p.goto(base+'report.html?session=a1');
    await p.click('#answer-card summary');
    await p.fill('#answer-card textarea','캐시를 적용했습니다.');
    await p.click('#answer-again');
    await p.getByText(revised.follow_up).waitFor();
    await p.goto(base+'report.html?session=c1');
    await p.click('#retry-link');
    await p.waitForSelector('#question-text');
    assert.equal(await p.innerText('#question-text'),checked.follow_up);
    await p.reload();
    await p.waitForSelector('#question-text');
    assert.equal(await p.innerText('#question-text'),checked.follow_up);
  },
  async 'PDF reading prevents both click and keyboard navigation'(b) {
    let finish;
    const waiting=new Promise(resolve=>finish=resolve);
    const {p,calls}=await open(b,{resume:async json=>{
      await waiting;
      return json({pages:1,trimmed:false,text:'도서 예약 API를 개발했습니다.'});
    }});
    await fill(p,'');
    await p.setInputFiles('#resume-pdf',{name:'cv.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-')});
    await p.getByText('PDF를 읽고 있어요.').waitFor();
    assert.ok(await p.isDisabled('#start-session'));
    await p.press('#role','Enter');
    assert.equal(await p.isVisible('#question-list'),false);
    finish();
    await p.waitForSelector('#start-session:enabled');
    await next(p);
    await p.locator('#question-list li').nth(2).waitFor();
    assert.equal(calls.write[0].resume,'도서 예약 API를 개발했습니다.');
  },
  async 'mode changes preserve custom questions, evidence and exclusions'(b) {
    const {p,calls}=await open(b);
    await fill(p);
    await next(p);
    await p.locator('#question-list textarea').nth(2).fill('수정한 질문입니다.');
    await p.getByText('기존 근거 유지').click();
    await p.locator('#question-list input').nth(3).uncheck();
    await p.click('#question-add');
    await p.locator('#question-list textarea').last().fill('내 질문입니다.');
    for (const value of ['20','30','0','10']) {
      await p.click('#prev-step');
      await p.selectOption('#mock-duration',value);
      await next(p);
      await p.waitForSelector('#question-list textarea');
      assert.ok((await texts(p)).includes('수정한 질문입니다.'));
      assert.ok((await texts(p)).includes('내 질문입니다.'));
      assert.equal(await p.locator('#question-list input:not(:checked)').count(),1);
    }
    assert.equal(calls.write.length,1);
    await next(p);
    await p.locator('#focus-all').check();
    await next(p);
    await p.waitForURL('**/practice.html**');
    const rows=calls.saved[0].interview.questions;
    assert.equal(rows.find(q=>q.question==='수정한 질문입니다.').source,made()[0].source);
    assert.ok(!rows.some(q=>q.basis==='posting'));
  },
  async 'erasure invalidates open reports and practice without another review'(b) {
    const {p,calls}=await open(b,{sessions:[kept],review:json=>json(checked)});
    await p.goto(base+'home.html');
    await seed(p,[{...said(1,'이전 전사'),answer:{text:'수정 전사',review:checked}}]);
    const reportTab=await p.context().newPage();
    const practice=await p.context().newPage();
    await reportTab.goto(base+'report.html?session=a1');
    await reportTab.waitForSelector('#answer-card .follow');
    await practice.goto(base+'practice.html?sessionId=s1&type=interview&q=1');
    await practice.waitForSelector('#question-text');
    await p.goto(base+'create-project.html?type=interview&mode=existing');
    await p.click('#forget-questions');
    await p.locator('#forget-questions').waitFor({state:'hidden'});
    await practice.getByText('다른 탭에서 면접 질문을 삭제했어요.',{exact:false}).waitFor({timeout:6000});
    await reportTab.waitForFunction(()=>document.querySelector('#answer-card')?.hidden,null,{timeout:6000});
    await reportTab.waitForSelector('#retry-link',{timeout:6000});
    assert.ok(!(await reportTab.innerText('body')).includes('인덱스'));
    assert.equal(calls.review.length,0);
  },
  async 'server-side deletion prevents stale review submission'(b) {
    const {p,calls}=await open(b,{sessions:[{...kept,interview:null}],review:json=>json(checked)});
    await p.goto(base+'home.html');
    await seed(p,[{...said(1,'이전 전사'),answer:{text:'수정 전사',review:checked}}]);
    await p.goto(base+'report.html?session=a1');
    await p.click('#answer-card summary');
    await p.click('#answer-again');
    await p.waitForFunction(()=>document.querySelector('#answer-card')?.hidden);
    await p.waitForSelector('#retry-link');
    assert.equal(calls.review.length,0);
  },
  async 'other kinds keep their steps'(b) {
    const { p, calls } = await open(b);
    for (const type of ['presentation', 'free']) {
      await p.goto(base + 'create-project.html?type=' + type);
      await p.locator('#project-name').fill('연습');
      assert.equal(await p.locator('#role').isVisible(), false);
      await next(p);
      await p.locator('#focus-all').check();
      await next(p);
      await p.waitForURL('**/practice.html**');
      assert.equal(calls.saved.at(-1).interview, undefined);
      await p.locator('#mode-picker').waitFor();
      assert.equal(await p.locator('#question-card').isVisible(), false);
    }
  },
};

const b = await launch({ args: [] });
const queue = Object.entries(checks).filter(([name]) => !only.length || only.some((x) => name.includes(x)));
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let item; (item = queue.shift()); ) {
    try {
      await item[1](b);
      console.log('PASS', item[0]);
    } catch (error) {
      console.log('FAIL', item[0], String(error.message).split('\n').slice(0, 6).join(' '));
      process.exitCode = 1;
    }
  }
}));
await b.close();
