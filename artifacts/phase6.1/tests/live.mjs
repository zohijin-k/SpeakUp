// Live practice with a real face model on a recorded test face. Needs the disposable QA stack
// (artifacts/phase2/tests/stack.sh). Virtual camera and microphone, muted output.
//
//   bash artifacts/phase4.3/tests/run.sh artifacts/phase6.1/tests/live.mjs
import assert from 'node:assert/strict';
import { base, browser, setup } from '../../phase4.3/tests/browser.mjs';

const b = await browser();
async function begin(mode, goal) {
  const { p, trace } = await setup(b);
  // The camera goes through a canvas, so the check can take the face away.
  await p.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await get(c);
      if (!c.video) return stream;
      const [input] = stream.getVideoTracks();
      const video = document.createElement('video');
      video.muted = true;
      video.srcObject = new MediaStream([input]);
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      setInterval(() => {
        if (window.away) ctx.fillRect(0, 0, canvas.width, canvas.height);
        else ctx.drawImage(video, 0, 0);
      }, 50);
      stream.removeTrack(input);
      stream.addTrack(canvas.captureStream(20).getVideoTracks()[0]);
      return stream;
    };
  });
  await p.goto(base + 'practice.html?project=QA&type=free&goal=' + encodeURIComponent(goal));
  await p.click('button[data-mode=' + mode + ']:enabled');
  await p.click('#btn-start:enabled');
  await p.waitForSelector('body[data-state=recording]');
  return { p, trace };
}
const state = (p) => p.getAttribute('body', 'data-state');
try {
  {
    const { p, trace } = await begin('avatar', '말 속도');
    await p.waitForTimeout(1500);
    await p.click('#btn-pause');
    await p.evaluate(() => (window.away = true));
    await p.waitForTimeout(5000);
    assert.equal(await state(p), 'paused');
    await p.evaluate(() => (window.away = false));
    await p.waitForTimeout(1000);
    await p.click('#btn-pause');
    await p.waitForTimeout(1500);
    assert.equal(await state(p), 'recording');
    console.log('PASS stepping away during a pause keeps the recording');
    // The documented limit still applies while recording.
    await p.evaluate(() => (window.away = true));
    await p.waitForSelector('body[data-state=error]', { timeout: 9000 });
    console.log('PASS a lost face while recording still stops');
    assert.deepEqual(trace.errors, []);
    await p.context().close();
  }
  const kinds = async (goal) => {
    const { p, trace } = await begin('camera', goal);
    await p.evaluate(() => (window.away = false));
    await p.waitForTimeout(16000);
    const sent = trace.requests
      .filter((r) => r.path.endsWith('/agent-feedback'))
      .map((r) => JSON.parse(r.data.toString()).kind);
    await p.context().close();
    return new Set(sent);
  };
  const [voice, body] = await Promise.all([kinds('말 속도'), kinds('표정,제스처')]);
  console.log('speed only:', [...voice], '· expression and gesture:', [...body]);
  for (const kind of ['gaze', 'smile_absence', 'motion_absence', 'filler', 'content'])
    assert.ok(!voice.has(kind), kind);
  assert.ok(body.has('smile_absence') || body.has('motion_absence'));
  console.log('PASS live coaching follows the chosen items');
} catch (error) {
  console.log('FAIL', error.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
