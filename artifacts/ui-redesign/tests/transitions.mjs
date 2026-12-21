import {launch} from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// Disposable QA workspace only. Slow down scripts and identity lookup to expose intermediate frames.
const browser = await launch();
const base = 'http://127.0.0.1:18001/';
const routes = [
  ['toeic.html', '.prompt', '#surface .options'],
  ['english.html?exam=opic', '#actions button', '.prompt-label'],
  ['dashboard.html', '#projects a', '#reports h1'],
  ['profile.html', '#goal', '#study h2'],
  ['create-project.html', '#project-name', '#wizard-title'],
];

function observeLayout() {
  const bounds = selector => {
    const node = document.querySelector(selector);
    if (!node?.checkVisibility({visibilityProperty: true})) return null;
    const {x, y, width, height} = node.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  };
  window.layouts = new Set();
  function sample() {
    if (document.body) {
      window.layouts.add(JSON.stringify({
        nav: bounds('.site-nav'),
        tabs: bounds('.workspace-bar'),
        links: [...document.querySelectorAll('.site-nav a')].map(a => Math.round(a.getBoundingClientRect().x)),
        login: !!bounds('#email[type=email]'),
        theme: document.documentElement.dataset.theme,
      }));
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.route('https://**/*', route => route.abort());
  await page.goto(base);
  const loads = [];
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) loads.push(new URL(frame.url()).pathname);
  });
  await page.click('.guide a[href="toeic.html"]');
  await page.waitForSelector('#signup-btn:enabled');
  assert.deepEqual(loads, ['/create-project.html'], 'guide links go directly to sign-in');
  const email = randomUUID() + '@example.test';
  await page.fill('#email', email);
  const login = await page.locator('#email').elementHandle();
  for (const [path] of routes) {
    await page.click(`.site-nav a[href="${path}"]`);
    await page.waitForSelector(`.site-nav a[aria-current][href="${path}"]`);
    assert.equal(await login.inputValue(), email, 'stay on the same sign-in form');
  }
  console.log('PASS guest sign-in navigation');
  await page.fill('#password', randomUUID());
  await page.click('#signup-btn');
  await page.click('#signup-submit');
  await page.waitForSelector('#project-name');
  const delay = ms => async route => {
    await new Promise(resolve => setTimeout(resolve, ms));
    await route.continue();
  };
  await page.route('**/api/auth/me', delay(250));
  await page.route('**/assets/*.js', delay(80));
  await page.addInitScript(observeLayout);

  for (const [width, height] of [[1440, 900], [1280, 800], [1280, 720], [390, 844], [360, 740]]) {
    await page.setViewportSize({width, height});
    let links, geometry;
    for (const theme of ['light', 'dark']) {
      if (await page.getAttribute('html', 'data-theme') !== theme) await page.click('#theme');
      for (const [path, ready, heading] of routes) {
        await page.click(`.site-nav a[href="${path}"]`);
        await page.waitForURL(base + path);
        await page.waitForSelector(ready);
        await page.waitForSelector('.site-nav [aria-current="page"][href="' + path + '"]');
        const frames = await page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return [...window.layouts].map(JSON.parse);
        });
        const navHeight = width <= 740 ? 94 : 64;
        links ??= frames[0].links;
        assert.deepEqual(frames, [{
          nav: [0, 0, width, navHeight],
          tabs: [0, navHeight, width, width <= 740 ? 58 : 64],
          links, login: false, theme,
        }], width + ' ' + theme + ' ' + path);
        // Overview pages share the action target but have a centered reading area.
        const layout = await page.evaluate(selector => {
          const rect = key => document.querySelector(key).getBoundingClientRect();
          const action = rect('.workspace-actions .btn-primary');
          const result = {right: innerWidth - action.right, bottom: innerHeight - action.bottom, height: action.height};
          if (document.querySelector('main.overview')) {
            const content = rect('.overview-content');
            result.centered = Math.abs(content.left - (innerWidth - content.right)) < 1;
            result.noSidebar = !document.querySelector('.context-list');
          } else if (innerWidth > 900) {
            const side = rect('.context-list');
            Object.assign(result, {
              rail: [side.x, side.y, side.width, side.height].map(Math.round),
              content: [rect(selector).x, rect(selector).y].map(Math.round),
            });
          }
          return result;
        }, heading);
        geometry ??= layout;
        const expected = path === 'dashboard.html'
          ? {right:geometry.right, bottom:geometry.bottom, height:geometry.height, centered:true, noSidebar:true}
          : geometry;
        assert.deepEqual(layout, expected, width + ' ' + theme + ' ' + path);
      }
      console.log('PASS', width, height, theme, routes.length, 'navigation transitions');
    }
  }
} finally {
  await browser.close();
}
