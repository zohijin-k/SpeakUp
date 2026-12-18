import assert from 'node:assert/strict';
import { setup, base } from '../../phase4.3/tests/browser.mjs';
import { launch } from '../../phase1.1/tests/silent.mjs';
const b = await launch({
  args: ['--use-file-for-fake-audio-capture=' + process.cwd() + '/.venv/phase3.wav'],
});
const { p, trace } = await setup(b);
p.on('pageerror', (e) => console.error(e.message));
p.on('dialog', (d) => d.accept());
p.setDefaultTimeout(18000);
const click = (name) => p.getByRole('button', { name, exact: true }).click();
const wait = (name) => p.getByRole('button', { name, exact: true }).waitFor();
const state = (s) => p.waitForSelector('[data-state=' + s + ']');
const url = base + 'english.html?exam=opic';
const rows = () => p.evaluate(async () => (await import('/src/opic/store.ts')).list());
const waitReview = () => p.getByText('오픽 복습', { exact: true }).waitFor();
const screenshot = async (name) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(120);
    const layout = await p.evaluate(() => [
      document.documentElement.scrollHeight <= innerHeight,
      document.documentElement.scrollWidth <= innerWidth,
      ...[...document.querySelectorAll('main,.paper')].map((el) => el.scrollWidth <= el.clientWidth + 1),
    ]);
    assert(layout.every(Boolean), name + ' ' + width + ' ' + layout);
    await p.screenshot({ path: 'artifacts/phase5/screens/' + name + '-' + width + '.png' });
  }
  await p.setViewportSize({ width: 1280, height: 800 });
};
await p.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) {
    this.playbackRate = 10;
    return play.apply(this, a);
  };
});
async function enter() {
  await p.goto(url);
  await click('모의고사');
  await p.getByLabel('공원', { exact: true }).check();
  await p.locator('#save-survey').uncheck();
  await click('난이도 선택');
  await p.locator('.option').nth(2).click();
  await click('샘플 질문 듣기');
  await click('마이크 점검 시작');
  await wait('연습 녹음 종료');
  await p.waitForTimeout(400);
  await click('연습 녹음 종료');
  await click('본시험 시작');
  await state('ready');
}
try {
  await p.goto(url);
  await wait('유형별');
  await screenshot('desk');
  await click('유형별');
  await screenshot('types');
  await p.locator('.option').filter({ hasText: '일상과 습관' }).click();
  await p.locator('.option').filter({ hasText: '공원' }).click();
  await click('질문 가리기');
  assert.equal(await p.locator('.prompt').count(), 0);
  await click('질문 보기');
  await click('힌트 보기');
  await screenshot('hint');
  await p.route('**/opic/op-park-02-v1.mp3', (r) => r.fulfill({ status: 500 }), { times: 1 });
  await click('질문 듣기');
  await p.getByText(/질문을 재생하지/).waitFor();
  await click('질문 듣기');
  await click('답변 녹음 시작');
  await state('recording');
  await p.waitForTimeout(4500);
  await p.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'clips') {
        IDBObjectStore.prototype.add = add;
        this.transaction.abort();
        return;
      }
      return add.apply(this, args);
    };
  });
  await click('녹음 종료');
  await wait('저장 재시도');
  assert.equal((await rows())[0].answers.length, 0);
  await click('저장 재시도');
  await waitReview();
  console.log('PASS type, hide, hint, playback error + retry, atomic abort + retry');
  await p.route('**/api/english', (r) => r.fulfill({ status: 503 }), { times: 1 });
  await click('저장 답변 분석 · 1');
  await p.getByText(/분석 일부/).waitFor();
  await p.reload();
  await click('저장 답변 분석 · 1');
  await p.waitForSelector('#transcript', { timeout: 120000 });
  assert.equal(trace.files[0].sha, trace.files[1].sha);
  const original = (await rows())[0].answers[0].result;
  const revised = 'I visit the park every Sunday. I can to go there with friends.';
  await p.fill('#transcript', revised);
  await click('전사 확인 후 검토');
  await p.getByText(/확인한 전사/).waitFor({ timeout: 90000 });
  const a = (await rows())[0].answers[0];
  assert.deepEqual(a.result, original);
  assert.equal(a.confirmed.text, revised);
  assert(a.confirmed.task.grammar.length);
  await p.getByText('과제별 근거 후보').scrollIntoViewIfNeeded();
  await screenshot('feedback');
  await click('복습 완료');
  await p.getByRole('link', { name: '같은 문항 다시 연습' }).click();
  await click('답변 녹음 시작');
  await state('recording');
  await p.waitForTimeout(1650);
  await p.reload();
  await waitReview();
  assert((await rows())[0].answers[0].interrupted);
  await p.getByText('같은 질문의 두 답변').waitFor();
  await screenshot('compare');
  await p.getByRole('link', { name: '비슷한 새 문항' }).click();
  await state('ready');
  const [newer, old] = await rows();
  assert.notEqual(newer.questions[0].question_id, old.questions[0].question_id);
  assert.equal(newer.questions[0].question_type, old.questions[0].question_type);
  console.log(
    'PASS server failure + reload + identical blob retry, real STT, confirmed text, preserved metrics, checkpoint, compare, similar',
  );
  await p.goto(base + 'home.html');
  await p.waitForSelector('#recent-practice a');
  assert.match(await p.innerText('#recent-practice'), /오픽/);
  await p.goto(base + 'dashboard.html');
  await p.locator('#preview h2').filter({ hasText: '공원' }).waitFor();
  await p.goto(url + '&records');
  await p.getByText(/추천 답변/).waitFor();
  await screenshot('records');
  console.log('PASS home, dashboard, review recommendation');
  await enter();
  await screenshot('live');
  const mock = (await rows())[0];
  assert.deepEqual(mock.survey, []);
  assert(mock.questions.some((q) => q.topic === '공원'));
  await click('무응답으로 이동');
  await click('질문 듣기');
  await click('답변 녹음 시작');
  await state('recording');
  await p.waitForTimeout(1400);
  await p.evaluate(() =>
    [...testTracks]
      .filter((t) => t.readyState === 'live')
      .forEach((track) => track.dispatchEvent(new Event('ended'))),
  );
  await state('ready');
  await p.reload();
  await state('ready');
  assert.equal((await rows())[0].answers.length, 2);
  assert((await rows())[0].answers[1].interrupted);
  await click('조기 종료');
  await waitReview();
  assert.equal((await rows())[0].end, '조기 종료');
  console.log('PASS survey without retention, skipped, disconnect, reload, early finish');
  await enter();
  await click('질문 듣기');
  await click('답변 녹음 시작');
  await state('recording');
  await p.waitForTimeout(1400);
  await p.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 2400001;
  });
  await waitReview();
  assert.equal((await rows())[0].end, '시간 만료');
  console.log('PASS forced timeout while recording');
  await p.goto(url + '&records');
  await p.getByRole('button', { name: '삭제', exact: true }).first().click();
  await p.waitForTimeout(400);
  assert(!(await rows()).some((r) => r.end === '시간 만료'));
  const saved = (await rows())[0];
  await p.evaluate(async () => {
    const api = await import('/src/app-api.ts');
    await api.signupUser(crypto.randomUUID() + '@example.test', crypto.randomUUID(), 'other');
  });
  await p.goto(url + '&run=' + saved.id);
  await wait('유형별');
  assert.equal((await rows()).length, 0);
  assert.deepEqual(trace.models, []);
  assert.deepEqual(trace.errors, []);
  console.log('PASS delete, scoped account isolation, no models, no JS errors');
} catch (e) {
  console.error(await p.locator('body').innerText());
  throw e;
} finally {
  await b.close();
}
