// Disposable QA stack. Virtual devices, actual recording, STT, reports and DB.
// A fixed follow-up makes the branch independent of the virtual mic's speech.
import assert from 'node:assert/strict';
import { base, browser, setup } from '../../phase4.3/tests/browser.mjs';

const b = await browser();
try {
  const { p, trace } = await setup(b);
  const follow = '요청이 겹칠 때 잠금을 선택한 이유는 무엇이었나요?';
  await p.route('**/api/interview/review', async route => {
    const body = route.request().postDataJSON();
    await route.fulfill({ json: {
      status: 'checked', items: [], mismatch: '',
      follow_up: body.focus ? '' : follow, follow_id: body.focus ? '' : 'reason',
    } });
  });
  // Shorten only the first 66-second answer deadline (10 minutes, six questions).
  await p.addInitScript(() => {
    const timeout = window.setTimeout;
    window.setTimeout = function (fn, ms, ...args) {
      if (ms === 66000 && document.body?.dataset.state === 'starting')
        return timeout(fn, 11000, ...args);
      return timeout(fn, ms, ...args);
    };
  });
  await p.goto(base + 'create-project.html?type=interview');
  await p.fill('#company', '가상서점');
  await p.fill('#role', '백엔드 개발자');
  await p.selectOption('#mock-duration', '10');
  await p.click('#start-session');
  await p.locator('#question-list li').nth(5).waitFor();
  await p.click('#start-session');
  await p.locator('#focus-chip-group label').first().click();
  await p.click('#start-session');
  await p.waitForURL('**/practice.html**');
  await p.click('button[data-mode=voice]:enabled');
  await p.waitForSelector('#btn-start:enabled');
  assert.equal(await p.innerText('.timer'), '01:06');
  for (const [width, height] of [[1440,900],[320,568],[390,844]]) {
    await p.setViewportSize({width,height});
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await p.locator('#btn-start').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1));
  }
  await p.click('#btn-start');
  await p.waitForSelector('body[data-state=recording]');
  assert.equal(await p.locator('#live-hud:visible,#btn-pause:visible').count(), 0);
  await p.waitForURL('**/loading.html**', { timeout: 24000 });
  console.log('PASS automatic submission without live coaching');
  await p.waitForURL('**/practice.html**', { timeout: 310000 });
  await p.waitForSelector('#btn-start:enabled');
  assert.equal(await p.innerText('#question-text'), follow);
  assert.ok((await p.innerText('#mock-left')).includes('09:'));
  const remaining = await p.innerText('#mock-left');
  await p.reload();
  await p.waitForSelector('#btn-start:enabled');
  assert.equal(await p.innerText('#question-text'), follow);
  await p.goto(base + 'create-project.html?type=interview&mode=existing');
  await p.getByRole('button', { name: '진행 중인 모의면접 이어서 하기' }).waitFor();
  await p.click('#start-session');
  await p.waitForURL('**/practice.html**');
  await p.waitForSelector('#btn-start:enabled');
  assert.equal(await p.innerText('#question-text'), follow);
  assert.equal(await p.innerText('#mock-left'), remaining);
  await p.check('#mock-end');
  await p.click('#btn-start');
  await p.waitForSelector('body[data-state=recording]');
  await p.waitForTimeout(11000);
  await p.click('#btn-stop');
  await p.waitForURL('**/report.html**', { timeout: 310000 });
  await p.getByText('실전 모의면접 종합 리포트').waitFor();
  assert.equal(await p.locator('.mock-summary li').count(), 2);
  assert.equal(await p.locator('.mock-summary a.btn-primary').count(), 0);
  assert.equal(await p.locator('#answer-card .follow').count(), 0);
  assert.ok(!trace.requests.some(r => r.path.includes('agent-feedback')));
  assert.deepEqual(trace.errors, []);
  console.log('PASS follow-up, reload, resume with remaining time, early finish, summary');
  await p.goto(base + 'create-project.html?type=interview&mode=existing');
  p.once('dialog', dialog => dialog.accept());
  await p.click('#forget-questions');
  await p.locator('#forget-questions').waitFor({state:'hidden'});
  await p.reload();
  const [row] = (await (await p.request.get(base + 'api/sessions')).json()).sessions;
  assert.deepEqual([row.title, row.situation, row.interview], ['AI 면접', 'AI 면접', null]);
  assert.ok(row.last_report);
  assert.ok(await p.evaluate(() => Object.entries(localStorage)
    .filter(([k]) => k.startsWith('speakup-completed'))
    .flatMap(([,v]) => JSON.parse(v)).filter(r => r.report && !r.question && !r.mock && !r.answer).length === 2));
  console.log('PASS erasure keeps both reports');
} finally {
  await b.close();
}
