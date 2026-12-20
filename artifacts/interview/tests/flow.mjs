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

async function open(b, { write, resume, review, sessions = [] } = {}) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['microphone'] });
  const calls = { write: [], review: [], saved: [], removed: 0 };
  await c.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    const post = r.request().method() === 'POST';
    const json = (json, status = 200) => r.fulfill({ json, status }).catch(() => {});
    if (u.origin + '/' !== base) return r.abort();
    if (u.pathname === '/api/auth/me') return json({ user: { id: 't1', email: 'a@example.test', display_name: 'T' } });
    if (u.pathname === '/api/interview/questions') {
      calls.write.push(r.request().postDataJSON());
      return write ? write(json, calls.write.length) : json({ questions: made(), focus: ['한강 배달 앱 · 주문 관리', '날씨 봇'] });
    }
    if (u.pathname === '/api/interview/review') {
      calls.review.push(r.request().postDataJSON());
      return review(json, calls.review.length);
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
      return json({ user_id: 't1', focus_goals: ['말 속도'], interview: (calls.saved.at(-1) ?? sessions[0])?.interview ?? null });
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

const checks = {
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
