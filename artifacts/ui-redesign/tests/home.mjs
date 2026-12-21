import {launch} from '../../phase1.1/tests/silent.mjs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';

const base = 'http://127.0.0.1:18001/';
const dir = 'artifacts/ui-redesign/home/';
mkdirSync(dir, {recursive:true});
const browser = await launch();
const errors = [];
try {
  const p = await browser.newPage({viewport:{width:1440,height:900}});
  p.setDefaultTimeout(6000);
  p.on('pageerror', error => errors.push(error.message));
  await p.route('https://**/*', route => route.abort());
  async function home() {
    await p.click('.wordmark');
    await p.waitForURL(base + 'home.html');
    await p.waitForSelector('#home-goal:not(:empty)');
    assert.equal(await p.getAttribute('.wordmark','aria-current'), 'page');
  }
  async function shot(name) {
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await p.screenshot({path:dir+name+'.jpg',quality:90});
  }
  async function fits(label) {
    const issues = await p.evaluate(() => {
      const list = [];
      const root = document.documentElement;
      if (root.scrollHeight > innerHeight || root.scrollWidth > innerWidth) list.push('page');
      for (const el of document.querySelectorAll('main,main *:not(option)')) {
        if (!el.offsetHeight || !el.offsetWidth) continue;
        if (el.scrollWidth > el.clientWidth + 2) list.push(el.id||el.className||el.tagName);
        if (el.matches('select, .workspace-actions .btn')) {
          const r = el.getBoundingClientRect();
          if(r.right>innerWidth || r.bottom>innerHeight || r.left<0 || r.top<0) list.push('control');
        }
      }
      return list;
    });
    assert.deepEqual(issues,[],label);
  }
  await p.goto(base);
  await p.waitForSelector('.guide');
  await home();
  assert.equal(await p.isVisible('.review-links'),false);
  await shot('guest');
  await p.click('.practice-links a[href="toeic.html"]');
  await p.waitForSelector('#signup-btn:enabled');
  assert.match(await p.innerText('#wizard-copy'),/토익스피킹/);
  await p.fill('#email',randomUUID()+'@example.test');
  await p.fill('#password',randomUUID());
  await p.click('#signup-btn');
  await p.click('#signup-submit');
  await p.waitForSelector('.prompt');
  await home();
  assert.equal(await p.getAttribute('#home-action','href'),base+'toeic.html');
  await p.click('.goal-link');
  await p.fill('#goal','토익스피킹 주 3회 연습');
  await p.fill('#exam-date','2027-02-21');
  await p.selectOption('#mode','voice');
  await p.click('[type=submit]');
  await p.waitForSelector('#saved:not(:empty)');
  await home();
  await p.waitForSelector('#recent-practice[aria-busy=false]');
  assert.equal(await p.locator('.context-list').count(),0);
  assert.match(await p.innerText('#recent-practice'),/저장한 연습/);
  assert.match(await p.innerText('#home-goal'),/주 3회/);
  assert.match(await p.innerText('#home-date'),/2027/);
  for(const [width,height] of [[1440,900],[1280,720],[390,844],[320,568],[844,390]]) {
    await p.setViewportSize({width,height});
    for (const theme of ['light','dark']) {
      if (await p.getAttribute('html','data-theme') !== theme) await p.click('#theme');
      await fits('home '+width);
      if(width>=1280 || width===390) await shot('home-'+width+'-'+theme);
    }
  }
  await p.click('#theme');
  await p.setViewportSize({width:1280,height:800});
  await p.click('#home-action');
  await p.waitForSelector('.prompt');
  await p.goto(base);
  await p.waitForSelector('.prompt');
  const type = p.getByLabel('유형',{exact:true});
  for (const [width,height] of [[1280,800],[390,844],[320,568]]) {
    await p.setViewportSize({width,height});
    await fits('toeic '+width);
    assert.equal(await p.locator('.site-nav').count(),1);
    await p.locator('#controls .btn-primary').click({trial:true});
    await shot('select-'+width);
  }
  await p.setViewportSize({width:1280,height:800});
  if(await type.evaluate(el=>getComputedStyle(el).appearance==='base-select')) {
    await type.click();
    await p.waitForSelector('select:open');
    await shot('open-light');
    await p.keyboard.press('Escape');
    assert.equal(await type.evaluate(el=>el.selectedIndex),0);
    await p.click('#theme');
    await type.click();
    await p.waitForSelector('select:open');
    await shot('open-dark');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.photo');
    console.log('PASS native picker, cancel, arrow keys and selection');
  }
  const phone = await browser.newPage({
    viewport:{width:320,height:568}, hasTouch:true, isMobile:true,
    storageState:await p.context().storageState(),
  });
  phone.setDefaultTimeout(6000);
  await phone.route('https://**/*',r=>r.abort());
  await phone.goto(base+'toeic.html');
  await phone.getByLabel('유형',{exact:true}).selectOption({index:4});
  await phone.getByLabel('문항',{exact:true}).selectOption({index:4});
  assert.equal(await phone.locator('[aria-label=문항] option:checked').textContent(), '5회 · 11번');
  await phone.waitForSelector('#controls .btn-primary');
  await phone.screenshot({path:dir+'touch-320.jpg',quality:90});
  await phone.route('**/api/sessions?*', r=>r.fulfill({json:{sessions:[
    {id:'long',title:'긴 세션 이름 '.repeat(20),focus_goals:['논리 흐름']},
    {id:'short',title:'면접 준비',focus_goals:['말 속도']},
  ]}}));
  await phone.goto(base+'create-project.html');
  await phone.click('[data-mode-choice=existing]');
  await phone.waitForSelector('#existing-session-detail strong');
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await phone.selectOption('#existing-session-select','short');
  assert.equal(await phone.innerText('#existing-session-detail strong'),'면접 준비');
  await phone.close();
  console.log('PASS simulated touch viewport, Q11 and long session names');
  await home();
  await p.click('.guide-link');
  await p.waitForSelector('.guide');
  await home();
  await p.click('.account');
  await p.click('[data-panel=account]');
  await p.click('#logout-btn');
  await p.waitForSelector('#login-btn:enabled');
  await home();
  assert.doesNotMatch(await p.innerText('main'),/주 3회|2027/);
  assert.deepEqual(errors,[]);
  console.log('PASS logo, guest sign-in, scoped goals, repeat visit, guide, logout, viewport and themes');
} finally { await browser.close(); }
