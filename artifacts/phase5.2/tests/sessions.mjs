// Records one free-practice session per input mode through the real local pipeline (Whisper base and
// Ollama on the QA stack, virtual camera and microphone) and keeps the stored report and replay media
// as fixtures for the report screens. Nothing is mocked here.
import { browser, setup, assert, fs } from './kit.mjs';
// STAGE=before records against the frozen baseline copy, so editing the working tree cannot reload the page.
const stage = process.env.STAGE || 'after';
const b = await browser();
try {
  for (const mode of process.argv.slice(2).length ? process.argv.slice(2) : ['voice', 'camera', 'avatar']) {
    const { p, trace, root } = await setup(b, stage);
    await p.goto(root + 'practice.html?project=대중교통%20발표&goal=말%20속도,시선%20처리,침묵%20구간,필러%20표현');
    await p.waitForSelector('button[data-mode]:enabled');
    await p.click('button[data-mode=' + mode + ']');
    await p.waitForSelector('#btn-start:enabled', { timeout: 60000 });
    await p.click('#btn-start');
    await p.waitForSelector('#btn-stop:enabled');
    await p.waitForTimeout(16000);
    await p.click('#btn-stop');
    await p.waitForURL(/loading.html/);
    await p.waitForSelector('#replay', { timeout: 280000 });
    const item = await p.evaluate(async () => {
      const store = await import('/src/session-store.ts');
      const session = store.getCompletedSessions()[0];
      const media = await store.sessionMedia(session, 'replay');
      const reader = new FileReader();
      await new Promise((resolve) => {
        reader.onload = resolve;
        reader.readAsDataURL(media.blob);
      });
      // The MIME type itself contains a comma (codecs=vp9,opus).
      return { session, media: reader.result.slice(reader.result.indexOf('base64,') + 7), type: media.blob.type };
    });
    assert.equal(item.session.mode, mode);
    assert.equal(item.session.stages.ai.status, 'complete');
    const axes = item.session.report.accuracy_per_axis.filter((x) => x.available).map((x) => x.axis);
    if (mode === 'voice') assert.deepEqual(axes, ['delivery']);
    else assert.ok(axes.includes('gaze'));
    assert.equal(
      trace.models.some((m) => m.endsWith('.vrm')),
      mode === 'avatar',
    );
    fs.writeFileSync('.venv/phase52-' + mode + '.json', JSON.stringify(item));
    assert.deepEqual(trace.errors, []);
    console.log(
      'PASS',
      mode,
      'real pipeline report',
      JSON.stringify({ axes, score: item.session.report.accuracy_overall, bytes: item.media.length }),
    );
    await p.context().close();
  }
} finally {
  await b.close();
}
