// Test the production CSS order served by the isolated Phase 2 QA stack.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { launch } from '../../phase1.1/tests/silent.mjs';

const url = 'http://127.0.0.1:18001/';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(8000);
await page.route('https://**/*', route => route.abort());
const cdp = await page.context().newCDPSession(page);
await cdp.send('DOM.enable');
await cdp.send('CSS.enable');

async function inspect(selector, shot) {
  await page.waitForSelector(selector);
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  const families = [...new Set(fonts.map(f => f.familyName))];
  if (process.platform === 'darwin') assert.deepEqual(families, ['Apple SD Gothic Neo']);
  const visible = await page.evaluate(() => {
    const doc = document.documentElement;
    const content = Array.from(document.querySelectorAll('body,body *')).filter(
      el => el.clientHeight && el.innerText && !el.matches('.ti'),
    );
    return doc.scrollHeight <= innerHeight && doc.scrollWidth <= innerWidth &&
      content.every(el => getComputedStyle(el).fontFamily.startsWith('"Apple SD Gothic Neo"'));
  });
  assert(visible, selector);
  console.log(selector, families.join(', '), 'PASS');
  if (shot) await page.screenshot({ path: 'artifacts/phase4.1/screens/ui-' + shot + '.png' });
}

try {
  await page.goto(url + 'index.html');
  await inspect('.home h1', 'home');
  await page.click('.home a[href="toeic.html"]');
  await page.waitForSelector('#login-btn:enabled');
  assert.match(await page.innerText('#wizard-copy'), /토익스피킹/);
  await inspect('#wizard-title', 'login');

  const email = randomUUID() + '@example.test';
  const password = randomUUID();
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#signup-btn');
  await page.click('#signup-submit');
  await inspect('.prompt', 'practice');
  await page.click('#theme');
  await page.reload();
  await page.waitForSelector('html[data-theme=dark] .prompt');
  await page.click('#theme');
  await page.waitForSelector('html[data-theme=light] .prompt');
  await page.goto(url + 'create-project.html');
  await page.click('#logout-btn');
  await page.waitForSelector('#login-btn:enabled');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(url + 'toeic.html');
  await page.waitForSelector('#login-btn:enabled');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.press('#password', 'Enter');
  await inspect('.prompt');
  await page.goto(url + 'create-project.html?mode=existing');
  await page.waitForSelector('[data-mode-choice=existing][aria-pressed=true]');
  await inspect('#wizard-title');
  await page.click('[data-mode-choice=new]');
  await page.click('#prev-step');
  await inspect('.home h1');
} finally {
  await browser.close();
}
