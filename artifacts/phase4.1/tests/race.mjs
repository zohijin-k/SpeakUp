import { browser, setup, select } from '../../phase2/tests/browser.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const b = await browser();
const audit = () => fs.readFileSync('.venv/phase2-audio.log', 'utf8');
try {
  for (const mode of ['voice', 'camera'])
    for (let i = 0; i < 3; i++) {
      const { p, trace } = await setup(b);
      const offset = audit().length;
      await p.addInitScript((i) => {
        const save = window.saveAudio;
        window.saveAudio = async (...args) => {
          await save(...args);
          if (i !== 2) {
            document.querySelector('#btn-stop:enabled')?.click();
            await new Promise((resolve) => setTimeout(resolve, i ? 150 : 0));
          }
        };
      }, i);
      await select(p, mode);
      await p.click('#btn-start:enabled');
      await p.waitForSelector('#btn-stop:enabled');
      if (i === 2) {
        await p.waitForTimeout(1350);
        await p.click('#btn-stop');
      }
      await p.waitForURL(/loading.html|report.html/);
      const hashes = trace.files.filter((f) => f.path === '/transcribe').map((f) => f.sha);
      const log = audit().slice(offset);
      const received = hashes.filter((h) => log.includes(' ' + h)).length;
      console.log(mode, i, hashes, received);
      if (process.argv[2] === 'before') assert.equal(received, 0);
      else {
        assert.equal(hashes.length, 1);
        assert.equal(received, 1);
      }
      await p.close();
    }
} finally {
  await b.close();
}
