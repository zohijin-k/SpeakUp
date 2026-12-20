// The whole interview practice on real servers: local model, local speech recognition, made-up
// résumé, virtual microphone, muted output. Needs the disposable QA stack
// (artifacts/phase2/tests/stack.sh). Two parts that do not depend on each other run side by side.
//
//   bash artifacts/phase4.3/tests/run.sh artifacts/interview/tests/live.mjs
import assert from 'node:assert/strict';
import { base, browser, setup } from '../../phase4.3/tests/browser.mjs';

const CV = `지원자 김가온 / 010-1234-5678 / gaon@example.test
캠퍼스 중고거래 앱 (4인 팀, 백엔드 담당, 2025.03-2025.08). Spring Boot, MySQL.
목록 조회 응답시간을 인덱스 추가로 1.8초에서 0.3초로 줄임. 교내 사용자 320명.
날씨 알림 봇 (개인). Python, AWS Lambda. 3개월 운영 중 2회 장애 발생, 재시도 로직 추가.
알고리즘 동아리 회장, 1년.`;
const b = await browser();

async function journey() {
  const { p, trace } = await setup(b);
  await p.goto(base + 'create-project.html?type=interview');
  await p.fill('#company', '한강배달');
  await p.fill('#role', '백엔드 개발자');
  await p.fill('#resume', CV);
  await p.locator('summary', { hasText: '채용 공고' }).click();
  await p.fill('#posting', '대규모 트래픽 처리 경험\n급여: 회사 내규');
  const began = Date.now();
  await p.click('#start-session');
  await p.locator('#question-list li').nth(3).waitFor({ timeout: 150000 });
  const list = await p.locator('#question-list li').evaluateAll((x) => x.map((l) => [l.querySelector('textarea').value, l.querySelector('small')?.textContent ?? '']));
  console.log('questions', Math.round((Date.now() - began) / 1000) + 's');
  for (const [q, s] of list) console.log(' -', q, s && '| ' + s);
  const tailored = list.filter(([, s]) => s.startsWith('이력서'));
  assert.ok(tailored.length >= 3 && list.some(([, s]) => s.startsWith('채용 공고')));
  for (const [q, s] of tailored) {
    assert.ok(CV.includes(s.replace('이력서 · ', '').split('  |  ')[0]), s);
    for (const n of q.match(/\d+(?:[.,:]\d+)*/g) ?? []) assert.ok(CV.includes(n), q);
  }
  await p.click('#start-session');
  await p.locator('#focus-chip-group label').first().click();
  await p.click('#start-session');
  await p.waitForURL('**/practice.html**');
  await p.getByRole('button', { name: '다음 질문' }).click();
  await p.getByRole('button', { name: '다음 질문' }).click();
  await p.click('button[data-mode=voice]:enabled');
  await p.click('#btn-start:enabled');
  await p.waitForSelector('body[data-state=recording]');
  assert.ok(await p.getByRole('button', { name: '다음 질문' }).isDisabled());
  await p.waitForTimeout(14000);
  await p.click('#btn-stop');
  await p.waitForSelector('#replay', { timeout: 200000 });
  assert.equal(await p.innerText('#report-focus-line'), `질문 3/${list.length} · ${list[2][0]}`);
  // The virtual microphone does not answer the question, so any status is right as long as each
  // quote is something that was really heard.
  await p.waitForFunction(() => JSON.stringify(localStorage).includes('follow_id'), null, { timeout: 90000 });
  const review = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('speakup-completed')).flatMap(([, v]) => JSON.parse(v)).find((s) => s.answer).answer);
  console.log('answer', review.review.status, review.review.items.length, 'items');
  for (const item of review.review.items.filter((i) => i.found)) assert.ok(review.text.replace(/\s+/g, ' ').includes(item.quote), item.quote);
  await p.click('#next-question');
  await p.getByText('질문 4/' + list.length).waitFor();
  // The final save keeps the questions, and neither it nor the server holds the résumé.
  const [row] = (await (await p.request.get(base + 'api/sessions')).json()).sessions;
  assert.ok(row.last_report && row.interview.questions.length === list.length);
  assert.ok(!JSON.stringify(row).includes('010-1234') && !('resume' in row.interview));
  assert.deepEqual(trace.errors, []);
  console.log('PASS from a résumé to the report and the next question');
}

async function rules() {
  const { p } = await setup(b);
  const other = (await setup(b)).p;
  // The other part uses the same model, so a request may wait its turn, as long as the server allows.
  const call = (page, method, path, data) => page.request.fetch(base + path, { method, timeout: 160000, ...(data && { data }) });
  const body = { title: '면접', scenario: 'interview', focus_goals: ['말 속도'],
    interview: { company: 'A', role: 'B', resume: CV, questions: [{ question: 'Q', source: 'S', basis: 'resume' }] } };
  const { session } = await (await call(p, 'POST', 'api/sessions', body)).json();
  assert.deepEqual(session.interview, { company: 'A', role: 'B', questions: body.interview.questions });
  // Saving a report without the questions does not lose them.
  const { interview, ...plain } = body;
  assert.ok((await (await call(p, 'POST', 'api/sessions', { ...plain, id: session.id, last_report: { x: 1 } })).json()).session.interview);
  assert.equal((await call(p, 'POST', 'api/sessions', { ...plain, interview: { questions: [] } })).status(), 400);
  assert.equal((await call(other, 'GET', 'api/sessions/' + session.id)).status(), 403);
  assert.equal((await call(other, 'DELETE', 'api/sessions/' + session.id + '/interview')).status(), 403);
  assert.equal((await call(p, 'DELETE', 'api/sessions/' + session.id + '/interview')).status(), 200);
  const left = await (await call(p, 'GET', 'api/sessions/' + session.id)).json();
  assert.deepEqual([left.interview, left.focus_goals], [null, ['말 속도']]);
  for (const [title, expected] of [['A B 면접', 'AI 면접'], ['내가 정한 이름', '내가 정한 이름']]) {
    const { session: legacy } = await (await call(p, 'POST', 'api/sessions', { ...body, title, situation: title })).json();
    assert.equal((await call(p, 'DELETE', 'api/sessions/' + legacy.id + '/interview')).status(), 200);
    const record = (await (await call(p, 'GET', 'api/sessions')).json()).sessions.find(s => s.id === legacy.id);
    assert.deepEqual([record.title,record.situation,record.interview],[expected,expected,null]);
  }
  const posting = await (await call(p, 'POST', 'api/interview/questions', {role:'마케터', posting:'고객 인터뷰와 설문 설계 경험 우대'})).json();
  assert.equal(posting.questions[0].basis, 'posting');
  const brief = await (await call(p, 'POST', 'api/interview/questions', {
    role:'백엔드 개발자', posting:'자격 요건\nSQL 필수\n백엔드 개발\n급여 협의',
  })).json();
  assert.deepEqual(brief.questions.map(q => q.source), ['SQL 필수', '백엔드 개발']);
  // A refused request never repeats the résumé, and signed-out visitors cannot use either address.
  const refused = await call(p, 'POST', 'api/interview/questions', { role: '', resume: CV });
  assert.equal(refused.status(), 400);
  assert.ok(!(await refused.text()).includes('김가온'));
  // The answer check: real models, the learner's own sentence, no résumé in a refusal.
  const asked = { question: '목록 조회 응답시간을 줄인 과정을 설명해 주세요.', role: '백엔드 개발자', basis: 'resume', source: '응답시간을 0.3초로 줄임' };
  const spoken = '목록 조회가 많이 느렸습니다. 저는 실행 계획을 보고 조회 쿼리에 인덱스를 추가했습니다. 그래서 응답시간이 0.5초로 줄었습니다.';
  const good = await (await call(p, 'POST', 'api/interview/review', { ...asked, answer: spoken })).json();
  assert.deepEqual(good.items.map((i) => [i.id, i.found, spoken.includes(i.quote)]), [['action', true, true], ['result', true, true]]);
  assert.ok(good.follow_up && good.mismatch.includes('0.5초'));
  const off = await (await call(p, 'POST', 'api/interview/review', { ...asked, answer: '어제는 친구와 바다에 가서 사진을 찍고 조개구이를 먹었습니다. 날씨가 아주 맑았습니다.' })).json();
  assert.ok(!off.items.some((i) => i.found), JSON.stringify(off));
  const bad = await call(p, 'POST', 'api/interview/review', { question: '', answer: CV });
  assert.equal(bad.status(), 400);
  assert.ok(!(await bad.text()).includes('김가온'));
  assert.equal((await call(p, 'POST', 'api/interview/other', {})).status(), 404);
  await call(other, 'POST', 'api/auth/logout');
  assert.equal((await call(other, 'POST', 'api/interview/review', { ...asked, answer: spoken })).status(), 401);
  assert.equal((await call(other, 'POST', 'api/interview/questions', { role: 'B', resume: CV })).status(), 401);
  assert.equal((await other.request.post(base + 'api/interview/resume', { multipart: { file: { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-') } } })).status(), 401);
  // A real PDF printed by the browser keeps its Korean words apart.
  const paper = await b.newPage();
  await paper.setContent('<p style="font-size:15px">카페 브랜드 인턴 6개월: 인스타그램 콘텐츠 48건 제작, 팔로워 2,100명에서 5,400명으로 증가</p>');
  const buffer = await paper.pdf();
  const read = await p.request.post(base + 'api/interview/resume', { multipart: { file: { name: 'a.pdf', mimeType: 'application/pdf', buffer } } });
  assert.match((await read.json()).text, /인스타그램 콘텐츠 48건 제작, 팔로워 2,100명에서 5,400명으로 증가/);
  console.log('PASS storage, ownership, erasing and PDF reading');
}

const done = await Promise.allSettled([journey(), rules()]);
for (const r of done) if (r.status === 'rejected') { console.log('FAIL', r.reason.message); process.exitCode = 1; }
await b.close();
