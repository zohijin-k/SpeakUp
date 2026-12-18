import { browser, base, dir, setup, select, download, hash } from './browser.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const b = await browser();
const clean = (text) =>
  assert.doesNotMatch(text, /data:(?:image|video)|base64,|[A-Za-z0-9+/]{300,}|blob:http/i);
const modes = process.argv.slice(2);
try {
  for (const mode of modes.length ? modes : ['avatar', 'voice', 'camera']) {
    const { p, trace } = await setup(b);
    const screen = (name) => p.screenshot({ path: dir + 'screens/' + mode + '-' + name + '.png' });
    const video = mode !== 'voice';
    try {
      console.log('BEGIN', mode, b.version());
      await select(p, mode, mode === 'avatar');
      await p.waitForSelector('#btn-start:enabled');
      assert.equal(await p.locator('[data-theme-toggle]').count(), 0);
      await p.click('#btn-start');
      await p.waitForSelector('#btn-stop:enabled');
      await p.waitForTimeout(5800);
      await screen('record');
      await p.evaluate(() => {
        document.querySelectorAll('button[data-mode]').forEach((b) => b.click());
      });
      assert.equal(await p.getAttribute('body', 'data-mode'), mode);
      await p.click('#btn-pause');
      const paused = await p.innerText('.timer');
      await p.waitForTimeout(1200);
      assert.equal(await p.innerText('.timer'), paused);
      assert.deepEqual(
        await p.evaluate(() => writers.filter((w) => w.state === 'paused').length),
        mode === 'avatar' ? 2 : 1,
      );
      await p.click('#btn-pause');
      await p.waitForTimeout(9400);
      assert.notEqual(await p.innerText('.timer'), paused);
      const a = await p.evaluate(() => snapshot());
      console.log('capture', JSON.stringify(a));
      assert.deepEqual(a.calls, [{ audio: true, video }]);
      assert.equal(a.exposures > 0, mode === 'camera');
      assert.deepEqual(
        a.recorders.filter((t) => t !== 'mic'),
        video ? [mode + '+mic'] : [],
      );
      if (mode === 'voice') assert.ok(a.recorders.length);
      await p.click('#btn-stop');
      await p.waitForURL(/loading.html/);
      const end = await p.evaluate(() => JSON.parse(sessionStorage.lastTracks));
      assert.ok(end.tracks.length && end.tracks.every((t) => t[1] === 'ended'));
      console.log('tracks released', JSON.stringify(end.tracks));
      await p.waitForSelector('#replay', { timeout: 260000 });
      await p.reload();
      await p.waitForSelector('#replay');
      const item = await p.evaluate(async () => {
        const store = await import('/src/session-store.ts');
        const s = store.getCompletedSessions()[0];
        const wrong = await store.sessionMedia(
          { ...s, mode: s.mode === 'voice' ? 'avatar' : 'voice' },
          'replay',
        );
        const swapped = await store.sessionMedia({ ...s, attempt: 'different' }, 'replay');
        const databases = await indexedDB.databases();
        const req = indexedDB.open(databases.find((x) => x.name.startsWith('speakup-media:')).name);
        const media = await new Promise((resolve) => {
          req.onsuccess = () => {
            const all = req.result.transaction('pending-media').objectStore('pending-media').getAll();
            all.onsuccess = () => resolve(all.result.map((x) => [x.binding.kind, x.blob.size]));
          };
        });
        return { s, wrong, swapped, media, local: JSON.stringify(localStorage) };
      });
      const { s } = item;
      clean(item.local);
      assert.equal(item.wrong, null);
      assert.equal(item.swapped, null);
      assert.equal(s.mode, mode);
      assert.equal(s.stages.ai.status, 'complete');
      assert.ok(s.report.recommendations.length && s.report.subtitle_segments.length);
      assert.ok(
        s.report.accuracy_per_axis.every(
          (x) => x.note && (x.available ? Number.isFinite(x.score) : x.score === null),
        ),
      );
      const axes = s.report.accuracy_per_axis.filter((x) => x.available).map((x) => x.axis);
      if (video) assert.ok(axes.includes('gaze'));
      else {
        assert.deepEqual(axes, ['delivery']);
        assert.equal(
          s.report.accuracy_overall,
          s.report.accuracy_per_axis.find((x) => x.axis === 'delivery').score,
        );
        assert.deepEqual(trace.models, []);
        assert.equal(await p.locator('#download-mp4-link').isVisible(), false);
      }
      if (mode === 'camera') assert.ok(!trace.models.some((m) => m.endsWith('.vrm')));
      assert.equal(await p.locator('#avatar-toggle-link').isVisible(), false);
      const remote = (await (await p.request.get(base + 'api/sessions')).json()).sessions.find(
        (row) => row.id === s.sessionId,
      ).last_report;
      assert.equal(remote.mode, mode);
      assert.deepEqual(remote.accuracy_per_axis, s.report.accuracy_per_axis);
      clean(JSON.stringify(remote));
      console.log(
        'report',
        JSON.stringify({
          mode,
          axes,
          score: s.report.accuracy_overall,
          segments: s.report.subtitle_segments.length,
          local: item.local.length,
          idb: item.media,
        }),
      );
      await p.click('#transcript summary');
      assert.ok((await p.innerText('#segments')).includes(s.report.subtitle_segments[0].text.trim()));
      await p.screenshot({ path: dir + 'screens/' + mode + '-report.png', fullPage: true });
      await p.click('#replay');
      assert.equal(
        await p.evaluate(() => document.querySelector('#modal-video').tagName),
        video ? 'VIDEO' : 'AUDIO',
      );
      await p.click('#modal-play');
      await p.waitForFunction(() => document.querySelector('#modal-video').currentTime > 0.35);
      await screen('replay');
      await p.click('[data-close-modal]');
      const saved = await download(p, '#download-video-link', '.venv/phase43-' + mode + '.webm');
      const mp4 = video ? await download(p, '#download-mp4-link', '.venv/phase43-' + mode + '.mp4') : null;
      const ws = {};
      for (const frame of trace.ws) {
        assert.equal(typeof frame, 'string');
        const { kind, data } = JSON.parse(frame);
        assert.ok(['vision', 'prosody'].includes(kind));
        assert.ok(Object.values(data).every((x) => ['number', 'boolean'].includes(typeof x)));
        ws[kind] = (ws[kind] || 0) + 1;
      }
      assert.ok(ws.prosody && Boolean(ws.vision) === video);
      const kind = mode === 'voice' ? 'audio' : mode === 'avatar' ? 'avatar' : 'original';
      const primary = trace.writes.find((x) => x.path === kind);
      assert.deepEqual(item.media, [[kind, primary.size]]);
      assert.equal(primary.sha, saved);
      assert.equal(trace.writes.length, mode === 'avatar' ? 2 : 1);
      const analysis = trace.files.filter((x) => x.path === '/analyze');
      assert.equal(analysis.length, 1);
      assert.equal(
        analysis[0].sha,
        trace.writes.find((x) => x.path === (mode === 'camera' ? 'original' : 'audio')).sha,
      );
      const server = fs.readFileSync('.venv/phase2-audio.log', 'utf8');
      if (video)
        assert.ok(
          server.includes('MEDIA .mp4 ' + fs.statSync('.venv/phase43-' + mode + '.mp4').size + ' ' + mp4),
        );
      for (const f of trace.files) {
        if (f.path === '/convert/mp4') assert.equal(f.sha, saved);
        else if (mode !== 'camera') assert.match(f.mime, /^audio\//);
        assert.ok(server.includes(' ' + f.size + ' ' + f.sha), f.sha);
      }
      let multipart = 0;
      for (const r of trace.requests) {
        if (r.type?.includes('multipart')) {
          multipart++;
          assert.ok(['/analyze', '/transcribe', '/convert/mp4'].includes(r.path));
          if (r.data?.includes('filename=')) {
            const start = r.data.indexOf('\r\n\r\n', r.data.indexOf('filename=')) + 4;
            const bytes = r.data.subarray(start, r.data.indexOf('\r\n--', start));
            if (bytes.length > 0) assert.ok(trace.files.some((f) => f.sha === hash(bytes)));
          }
        } else {
          assert.ok(r.type?.includes('application/json'));
          clean(r.data.toString());
        }
      }
      assert.equal(multipart, trace.files.length);
      assert.ok(trace.files.some((f) => f.path === '/transcribe'));
      assert.deepEqual(trace.errors, []);
      const result = {
        mode,
        ws,
        requests: trace.requests.map((r) => [r.path, r.bytes]),
        files: trace.files,
        writes: trace.writes,
        saved,
        mp4,
        models: trace.models,
      };
      console.log('PASS', JSON.stringify(result));
      fs.writeFileSync(dir + 'evidence/' + mode + '.json', JSON.stringify(result, null, 2) + '\n');
      await p.goto(base + 'create-project.html');
      await p.goto('http://127.0.0.1:15175/profile.html');
      await p.click('[data-panel=account]');
      p.once('dialog', (d) => d.accept());
      await p.click('#logout-btn');
      await p.waitForSelector('#login-btn');
      await p.evaluate(async () =>
        (await import('/src/app-api.ts')).signupUser(
          crypto.randomUUID() + '@example.test',
          crypto.randomUUID(),
          'B',
        ),
      );
      await p.reload();
      assert.equal(
        await p.evaluate(
          async (id) => (await import('/src/session-store.ts')).loadPendingMedia(id),
          s.mediaId,
        ),
        null,
      );
      assert.equal((await p.request.get(base + 'api/sessions/' + s.sessionId)).status(), 403);
      console.log('PASS isolated', mode);
    } catch (e) {
      console.log(
        'FAIL',
        mode,
        e,
        trace.errors,
        p.url(),
        (await p.innerText('body')).slice(-400),
        trace.files,
        trace.writes,
      );
      process.exitCode = 1;
    } finally {
      await p.close();
    }
  }
} finally {
  await b.close();
}
