import { browser, setup, base } from '../../phase2/tests/browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const b = await browser();
const sizes = [
  [390, 844],
  [320, 568],
  [768, 1024],
  [1280, 800],
  [1440, 900],
  [1024, 768],
];
let total = 0,
  bad = 0;
try {
  const { p, trace } = await setup(b);
  p.setDefaultTimeout(8000);
  await p.reload();
  await p.evaluate(
    async ([result, wav]) => {
      const { save } = await import('/src/toeic/store.ts');
      const blob = new Blob([Uint8Array.from(atob(wav), (x) => x.charCodeAt(0))], { type: 'audio/wav' });
      result.text += ' extremelyLongText'.repeat(1000) + 'English'.repeat(300);
      result.task.notes.push('긴 피드백과 오류 복구 안내 '.repeat(1000));
      result.task.coverage = false;
      result.task.grammar.push({
        source: 'I is',
        replacement: 'I am',
        sentence: 'I is here.',
        reason: '주어와 be 동사를 확인합니다.',
      });
      for (let i = 0; i < 81; i++) {
        const take = { id: crypto.randomUUID(), question: 's1q3', elapsed: 30000, bytes: blob.size, result };
        await save(
          {
            id: crypto.randomUUID(),
            created: Date.now() + i,
            mode: 'drill',
            questions: ['s1q3'],
            timed: true,
            complete: true,
            reason: '',
            takes: [take],
          },
          take,
          blob,
        );
      }
    },
    [
      JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json')).s1q3,
      fs.readFileSync('.venv/phase3.wav').toString('base64'),
    ],
  );
  await p.goto(base + 'toeic.html');
  await p.waitForSelector('select');
  await p.evaluate(() => {
    window.check = () => {
      const issues = [];
      const root = document.documentElement;
      if (root.scrollHeight > innerHeight || root.scrollWidth > innerWidth || scrollX || scrollY)
        issues.push('page');
      for (const e of document.querySelectorAll('main,main *')) {
        if (!e.offsetWidth || !e.offsetHeight) continue;
        const name = e.id || e.className || e.tagName;
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        const data = e.closest('#data');
        if (!e.matches('select,option,input,audio,img') && e.clientWidth && e.scrollWidth > e.clientWidth + 2)
          issues.push('width ' + name + ' ' + (e.scrollWidth - e.clientWidth));
        if (e.scrollHeight > e.clientHeight + 2 && ['hidden', 'clip'].includes(s.overflowY))
          issues.push('clip ' + name);
        if (!data && e.matches('a,button,time,audio,select,input,label,strong,span')) {
          if (
            r.left < 0 ||
            r.top < 0 ||
            r.right > innerWidth + 0.5 ||
            r.bottom > innerHeight + 0.5 ||
            !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
            issues.push('control ' + name + ' ' + e.textContent);
        }
        if (e.matches('img') && (!e.naturalWidth || s.objectFit !== 'contain' || r.height < 120))
          issues.push('photo');
        if (
          e.matches('table') &&
          e.rows.length === 4 &&
          r.bottom > e.closest('#data').getBoundingClientRect().bottom + 1
        )
          issues.push('table');
        if (e.matches('#head,#controls,.options,.switches,#studio,footer,#surface,.material,.rail,.entry')) {
          const rects = [...e.children].map((el) => el.getBoundingClientRect());
          rects.forEach((x, i) => {
            for (const y of rects.slice(i + 1)) {
              if (
                Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2 &&
                Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2
              )
                issues.push('overlap ' + name);
            }
          });
        }
      }
      const data = document.querySelector('#data');
      if (data.classList.contains('material') && data.scrollHeight > data.clientHeight + 1)
        issues.push('material scroll ' + (data.scrollHeight - data.clientHeight));
      return issues;
    };
  });
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const matrix = async (name, save = false) => {
    for (const [width, height] of sizes)
      for (const theme of ['light']) {
        await p.setViewportSize({ width, height });
        const tag = width + 'x' + height + '-' + theme;
        const issues = await p.evaluate(async (theme) => {
          document.documentElement.dataset.theme = theme;
          const img = document.querySelector('#data img');
          if (img) await img.decode();
          return check();
        }, theme);
        total++;
        if (issues.length) {
          bad++;
          console.log(name, tag, issues);
        }
        if (save && process.env.SHOTS && ([390, 1440].includes(width) || ['photo', 'table'].includes(name))) {
          await p.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          const path = 'artifacts/phase4.3/screens/' + name + '-' + tag;
          await p.screenshot({ path: path + '.jpg', quality: 75 });
          if ([390, 1440].includes(width) && ['photo', 'table'].includes(name))
            await p.screenshot({ path: path + '-full.jpg', quality: 75, fullPage: true });
        }
      }
    console.log(name, 'total', total, 'issues', bad);
  };
  for (const [width, height] of sizes)
    for (const theme of ['light']) {
      await p.setViewportSize({ width, height });
      const items = await p.evaluate(async (theme) => {
        document.documentElement.dataset.theme = theme;
        const choose = (label, i) => {
          const e = document.querySelector('select[aria-label="' + label + '"]');
          e.selectedIndex = i;
          e.dispatchEvent(new Event('change'));
        };
        const states = [];
        for (let i = 0; i < 5; i++) {
          choose('유형', i);
          const list = document.querySelector('select[aria-label=문항]').options.length;
          for (let k = 0; k < list; k++) {
            choose('문항', k);
            const img = document.querySelector('#data img');
            if (img) await img.decode();
            states.push(check());
          }
        }
        return states;
      }, theme);
      assert.equal(items.length, 55);
      total += 55;
      items.forEach((issues, i) => {
        if (issues.length) {
          bad++;
          console.log(width, height, theme, i, issues);
        }
      });
    }
  console.log('bank', total, bad);
  await click('모의고사');
  await matrix('overview', true);
  await click('집중 연습');
  await p.getByLabel('유형').selectOption({ index: 3 });
  await p.uncheck('input');
  await click('녹음 시작');
  await p.waitForSelector('body[data-state=answer]');
  await matrix('table', true);
  await p.waitForTimeout(800);
  await p.route('**/api/english', (r) => r.fulfill({ status: 503 }));
  await click('녹음 종료');
  await p.waitForSelector('button:text("분석 계속")');
  await matrix('failure');
  await click('기록');
  await matrix('list');
  await click('복습 필요');
  assert.equal(await p.locator('.entry').count(), 82);
  await matrix('queue');
  await click('성장 분석');
  await matrix('growth');
  await click('전체 기록');
  await p.locator('.entry').nth(1).click();
  for (const t of ['피드백', '전사', '측정', '비교', '문제']) {
    await click(t);
    if (t === '전사' || t === '피드백') assert((await p.innerText('#data')).length > 10000);
    await matrix(t === '피드백' ? 'review' : t, t === '피드백');
  }
  await click('기록');
  await p.locator('#head button').first().click();
  await p.check('input');
  await matrix('photo', true);
  await click('연습 시작');
  await p.waitForSelector('body[data-state=prepare]');
  await matrix('countdown');
  await click('중단');
  assert.deepEqual(trace.errors, []);
  console.log({ total, bad });
  assert.equal(bad, 0);
} finally {
  await b.close();
}
