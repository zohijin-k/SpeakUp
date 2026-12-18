import assert from 'node:assert/strict';
import { setup, base, browser } from '../../phase4.3/tests/browser.mjs';

// Isolate an empty eighth recording from OS sleep and timer behavior.
const b = await browser();
try {
  const { p, trace } = await setup(b);
  p.on('dialog', (d) => d.accept());
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const state = (s) => p.waitForSelector('[data-state=' + s + ']');
  const read = () =>
    p.evaluate(async () => {
      const { list, audio } = await import('/src/opic/store.ts');
      const run = (await list())[0];
      const clips = await Promise.all(
        run.answers.map(async (a) => {
          const clip = await audio(a.id);
          const hash = await crypto.subtle.digest('SHA-256', await clip.arrayBuffer());
          return { id: a.id, plays: a.plays, bytes: clip.size, digest: Array.from(new Uint8Array(hash)) };
        }),
      );
      return { id: run.id, created: run.created, plays: run.plays, clips };
    });
  await p.goto(base + 'english.html?exam=opic');
  await p.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      this.playbackRate = 10;
      return play.apply(this, args);
    };
  });
  await click('모의고사');
  await p.getByLabel('공원', { exact: true }).check();
  await click('난이도 선택');
  await p.locator('.option').nth(2).click();
  await click('샘플 질문 듣기');
  await click('마이크 점검 시작');
  await p.getByText('연습 녹음 종료', { exact: true }).waitFor();
  await p.waitForTimeout(550);
  await click('연습 녹음 종료');
  await click('본시험 시작');
  for (let n = 1; n <= 7; n++) {
    await state('ready');
    await click('질문 듣기');
    await click('답변 녹음 시작');
    await state('recording');
    await p.waitForTimeout(550);
    await click('답변 저장 후 다음');
    await state(n === 7 ? 'adjust' : 'ready');
  }
  await click('비슷하게 · 3');
  await state('ready');
  await click('질문 듣기');
  await p.getByText('답변 녹음 시작', { exact: true }).waitFor();
  const before = await read();
  assert.equal(before.clips.length, 7);
  assert(before.clips.every((c) => c.bytes > 0));
  assert.equal(before.plays, 1);
  await p.evaluate(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...args) {
      MediaRecorder.prototype.start = start;
      this.ondataavailable = () => {};
      return start.apply(this, args);
    };
  });
  await click('답변 녹음 시작');
  await state('recording');
  await p.waitForTimeout(550);
  await click('답변 저장 후 다음');
  await p.getByText(/녹음이 비어 있습니다/).waitFor();
  assert.match(await p.innerText('h1'), /8번/);
  assert.deepEqual(await read(), before);
  await p.screenshot({ path: 'artifacts/phase5/screens/empty-retry.png' });
  console.log(
    'PASS simulated zero chunks in Q8, stayed on Q8, first 7 clips intact, start time unchanged, listens 1',
  );
  await click('답변 녹음 시작');
  await state('recording');
  await p.waitForTimeout(1600);
  await click('답변 저장 후 다음');
  await state('ready');
  assert.match(await p.innerText('h1'), /9번/);
  const after = await read();
  assert.equal(after.clips.length, 8);
  assert.deepEqual(after.clips.slice(0, 7), before.clips);
  assert.equal(after.created, before.created);
  assert.equal(after.id, before.id);
  assert.equal(after.clips[7].plays, 1);
  assert(after.clips[7].bytes > 0);
  await click('조기 종료');
  await p.getByText('오픽 복습', { exact: true }).waitFor();
  assert.deepEqual((await read()).clips, after.clips);
  assert.deepEqual(trace.requests, []);
  assert.deepEqual(trace.errors, []);
  console.log(
    'PASS retried Q8 without replay, advanced to Q9, saved bytes',
    after.clips[7].bytes,
    '8 SHA-256 hashes preserved through early finish',
  );
} finally {
  await b.close();
}
