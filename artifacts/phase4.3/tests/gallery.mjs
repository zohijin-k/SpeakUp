import { browser, dir } from './browser.mjs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await browser();
try {
  const p = await b.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(pathToFileURL(dir + 'compare.html').href);
  await p.click('#single');
  await p.waitForSelector('figure[hidden]', { state: 'attached' });
  await p.click('#both');
  await p.keyboard.press('ArrowRight');
  await p.waitForSelector('figure:first-child');
  assert.equal(await p.inputValue('#section'), 'speaking');
  const total = await p.evaluate(async () => {
    let count = 0;
    for (const option of document.querySelectorAll('#section option')) {
      for (const size of document.querySelectorAll('#width option')) {
        for (const stage of ['before', 'after']) {
          const img = new Image();
          img.src = stage + '/' + option.value + '-' + size.value + '-light.jpg';
          await img.decode();
          if (img.naturalWidth + ' × ' + img.naturalHeight !== size.textContent) throw Error(img.src);
          count++;
        }
      }
    }
    return count;
  });
  assert.equal(total, 264);
  assert.deepEqual(errors, []);
  console.log('PASS compare view, keyboard and all', total, 'screenshots decoded at expected dimensions');
} finally {
  await b.close();
}
