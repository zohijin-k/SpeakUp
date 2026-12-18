import { browser, dir, setup, select } from './browser.mjs';
import assert from 'node:assert/strict';
const b = await browser();
try {
  for (const [fault, mode] of [
    ['denyCamera', 'camera'],
    ['denyCamera', 'avatar'],
    ['denyMic', 'voice'],
    ['vrm', 'avatar'],
    ['model', 'avatar'],
    ['lost', 'avatar'],
    ['render', 'avatar'],
    ['encoder', 'avatar'],
    ['async', 'avatar'],
    ['disconnect', 'avatar'],
    ['disconnect', 'voice'],
    ['disconnect', 'camera'],
    ['leave', 'voice'],
    ['logout', 'avatar'],
  ]) {
    const { p, trace } = await setup(b, fault);
    try {
      await select(p, mode);
      if (['render', 'encoder', 'async', 'disconnect', 'leave', 'logout'].includes(fault)) {
        await p.click('#btn-start:enabled');
        if (fault !== 'encoder') await p.waitForSelector('#btn-stop:enabled');
        if (fault === 'render')
          await p.evaluate(() =>
            document
              .querySelector('#avatar')
              .getContext('webgl2')
              .getExtension('WEBGL_lose_context')
              .loseContext(),
          );
        if (fault === 'disconnect')
          await p.evaluate(() => [...testTracks][0].dispatchEvent(new Event('ended')));
        if (fault === 'async') await p.evaluate(() => writers[0].dispatchEvent(new Event('error')));
        if (fault === 'leave' || fault === 'logout') {
          if (fault === 'leave') await p.goto('http://127.0.0.1:15175/dashboard.html');
          else {
            const tab = await p.context().newPage();
            await tab.route('https://**/*', (r) => r.abort());
            await tab.goto('http://127.0.0.1:15175/create-project.html');
            await tab.goto('http://127.0.0.1:15175/profile.html');
            await tab.click('[data-panel=account]');
            tab.once('dialog', (d) => d.accept());
            await tab.click('#logout-btn');
            await p.waitForURL('**/create-project.html');
          }
          const snap = await p.evaluate(() => JSON.parse(sessionStorage.lastTracks));
          assert.ok(snap.tracks.length && snap.tracks.every((t) => t[1] === 'ended'));
          console.log('PASS', fault, mode, snap.tracks);
          continue;
        }
      }
      await p.waitForSelector('#retry:visible');
      const state = await p.evaluate(() => snapshot());
      assert.ok(state.tracks.every((t) => t[1] === 'ended'));
      assert.equal(await p.getAttribute('body', 'data-state'), 'error');
      if (mode === 'avatar') {
        assert.equal(state.exposures, 0);
        assert.ok(state.recorders.every((x) => ['avatar+mic', 'mic'].includes(x)));
        assert.ok(await p.isVisible('#use-voice'));
        await p.screenshot({ path: dir + 'screens/error-' + fault + '.png' });
      }
      assert.equal(trace.writes.length, 0);
      assert.equal(trace.files.length, 0);
      assert.deepEqual(trace.errors, []);
      console.log('PASS', fault, mode, await p.innerText('#status'), JSON.stringify(state));
      if (fault === 'vrm') {
        await p.click('#retry');
        await p.waitForSelector('#btn-start:enabled');
        assert.equal(await p.locator('#avatar').count(), 1);
        console.log('PASS model retry');
      }
      if (fault === 'lost') {
        await p.click('#use-voice');
        await p.waitForSelector('#btn-start:enabled');
        assert.equal(await p.locator('#waveform').count(), 1);
        assert.deepEqual(await p.evaluate(() => audit.calls.map((x) => x.video)), [true, false]);
        console.log('PASS explicit voice choice');
      }
    } catch (e) {
      console.log('FAIL', fault, mode, e, trace.errors, await p.innerText('#status').catch(() => ''));
      process.exitCode = 1;
    } finally {
      await p.context().close();
    }
  }
} finally {
  await b.close();
}
