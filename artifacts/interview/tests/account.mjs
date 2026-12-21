// Run against the temporary "check" database only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { launch } from '../../phase1.1/tests/silent.mjs';

const base = 'http://127.0.0.1:28000/';
const email = randomUUID() + '@example.test';
const password = randomUUID();
const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: 375, height: 667 } });
  p.setDefaultTimeout(8000);
  const wait = (selector) => p.waitForSelector(selector);
  const enter = async () => {
    await wait('#login-btn:enabled');
    assert.equal(await p.isVisible('#display-name'), false);
    await p.fill('#email', email);
    await p.fill('#password', password);
  };
  await p.goto(base + 'create-project.html?return=profile');
  await enter();
  await p.click('#signup-btn');
  await p.fill('#display-name', '첫 이름');
  await p.press('#display-name', 'Enter');
  await wait('#exam:enabled');
  await p.selectOption('#exam', '오픽');
  await p.fill('#grade', 'IH');
  assert.equal(await p.innerText('#date-label'), '시험 예정일');
  await p.selectOption('#exam', '자유 연습');
  assert.equal(await p.isVisible('#grade'), false);
  assert.equal(await p.innerText('#date-label'), '면접·발표일');
  await p.click('#settings button[type=submit]');
  await p.click('[data-panel=account]');
  assert.equal(await p.inputValue('#name'), '첫 이름');
  await p.fill('#name', '  새 이름  ');
  await p.click('#name-form button');
  await wait('#name:enabled');
  assert.equal(await p.inputValue('#name'), '새 이름');
  const api = base + 'api/auth/me';
  assert.equal((await p.request.patch(api, { data: { display_name: '   ' } })).status(), 400);
  p.once('dialog', (dialog) => dialog.accept());
  await p.click('#logout-btn');
  await enter();
  assert.equal((await p.request.patch(api, { data: { display_name: '실패' } })).status(), 401);
  await p.press('#password', 'Enter');
  await p.click('[data-panel=account]');
  assert.equal(await p.inputValue('#name'), '새 이름');
  await p.click('.wordmark');
  await wait('#recent-practice[aria-busy=false]');
  assert.match(await p.innerText('#greeting'), /^새 이름님/);
  assert.equal(await p.innerText('#home-goal'), '면접·발표');
  console.log('PASS signup, account rename, login without name, home greeting and practice goals');
} finally {
  await b.close();
}
