import assert from 'node:assert/strict';
import { setup, base } from '../../phase4.3/tests/browser.mjs';
import { launch } from '../../phase1.1/tests/silent.mjs';
const real = process.argv.includes('--real');
const origin = real ? 'http://127.0.0.1:18001/' : base;
const b = await launch({
  args: ['--use-file-for-fake-audio-capture=' + process.cwd() + '/.venv/phase3.wav'],
});
const { p, trace } = await setup(b);
p.on('pageerror', (e) => console.error(e.message));
p.on('dialog', (d) => d.accept());
const click = (name) => p.getByRole('button', { name, exact: true }).click();
const wait = (name) => p.getByRole('button', { name, exact: true }).waitFor();
const state = (s) => p.waitForSelector('[data-state=' + s + ']');
const pause = (ms) => p.waitForTimeout(Math.max(0, ms));
const shot = async (name) => {
  if (real) return;
  await p.screenshot({ path: 'artifacts/phase5/screens/' + name + '.png' });
  assert(
    await p.evaluate(
      () =>
        document.documentElement.scrollHeight <= innerHeight &&
        document.documentElement.scrollWidth <= innerWidth,
    ),
  );
};
const url = origin + 'english.html?exam=opic';
await p.addInitScript((fast) => {
  const play = HTMLMediaElement.prototype.play;
  const start = MediaRecorder.prototype.start;
  window.overlap = 0;
  let sound;
  HTMLMediaElement.prototype.play = function (...args) {
    if (fast) this.playbackRate = 12;
    sound = this;
    return play.apply(this, args);
  };
  MediaRecorder.prototype.start = function (...args) {
    if (sound && !sound.paused && !sound.ended) window.overlap++;
    if (this.stream.getVideoTracks().length) throw Error('video');
    return start.apply(this, args);
  };
}, !real);
async function enter() {
  await p.goto(url);
  await wait('모의고사');
  await shot('topics');
  await click('모의고사');
  await p.getByLabel('공원', { exact: true }).check();
  await p.locator('#save-survey').check();
  await shot('survey');
  await click('난이도 선택');
  await p.locator('.option').nth(2).click();
  await click('샘플 질문 듣기');
  await click('마이크 점검 시작');
  await wait('연습 녹음 종료');
  await pause(600);
  await click('연습 녹음 종료');
  await wait('본시험 시작');
  await shot('tutorial');
  await click('본시험 시작');
  await state('ready');
}
async function test(delta, total) {
  const before = trace.requests.length;
  await enter();
  const t = Date.now();
  console.log('start', new Date(t).toISOString(), delta, total);
  for (let i = 1; i <= total; i++) {
    if (i === 8) {
      await state('adjust');
      await shot('adjust');
      await click(['더 쉽게 · 2', '비슷하게 · 3', '더 어렵게 · 4'][delta + 1]);
    }
    await state('ready');
    assert.equal(await p.locator('.prompt,[lang=en],textarea').count(), 0);
    await click('질문 듣기');
    await wait('답변 녹음 시작');
    if (i === 1) {
      await click('다시 듣기');
      await wait('답변 녹음 시작');
      assert.equal(await p.getByText('다시 듣기', { exact: true }).count(), 0);
      await shot('listening');
    }
    await click('답변 녹음 시작');
    await state('recording');
    if (i === 1) await shot('recording');
    if (real) {
      assert.equal(await p.evaluate(() => window.overlap), 0);
      console.log('recording', i, new Date().toISOString(), await p.innerText('#left'));
    }
    // A slow/suspended worker must never issue stop immediately on wake.
    if (real) {
      const target = t + (i === total ? 2400000 : i * 165000);
      await pause(Math.max(2500, target - Date.now()));
    } else await pause(480);
    // The last save navigates to review. Inspect the recording page before it is replaced.
    const overlaps = real && i === total ? 'see final transaction' : await p.evaluate(() => window.overlap);
    if (!real || i < total) await click('답변 저장 후 다음');
    console.log('question', i, Date.now() - t, overlaps);
    if (!real) assert.equal(overlaps, 0);
    if (i < total)
      await p.waitForFunction(
        (n) =>
          (document.body.dataset.state === 'adjust' && n === 7) ||
          (document.body.dataset.state === 'ready' &&
            document.querySelector('h1').innerText.includes(n + 1 + '번')),
        i,
      );
  }
  await p.getByText('오픽 복습', { exact: true }).waitFor();
  const info = await p.evaluate(async () => {
    const db = await new Promise((resolve) =>
      indexedDB.databases().then((d) => {
        const req = indexedDB.open(d.find((x) => x.name.includes('opic-v1')).name);
        req.onsuccess = () => resolve(req.result);
      }),
    );
    const runs = await new Promise((resolve) => {
      const r = db.transaction('runs').objectStore('runs').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    const run = runs.sort((a, b) => b.created - a.created)[0];
    const clips = await Promise.all(
      run.answers.map(
        (a, i) =>
          new Promise((resolve, reject) => {
            const request = db.transaction('clips').objectStore('clips').get(a.id);
            request.onerror = () => reject(request.error);
            request.onsuccess = () =>
              resolve({
                number: i + 1,
                q: run.questions[i].question_id,
                plays: a.plays,
                bytes: request.result?.size ?? 0,
                format: request.result?.type ?? '',
                interrupted: !!a.interrupted,
              });
          }),
      ),
    );
    return [
      run.end,
      run.answers.length,
      run.delta,
      run.answers.map((a) => a.elapsed),
      run.answers.every((a) => !a.skipped && !a.result),
      clips,
      Date.now() - run.created,
    ];
  });
  console.log('finish', JSON.stringify(info));
  assert.deepEqual(info.slice(0, 3), [real ? '시간 만료' : '완료', total, delta]);
  assert(info[4] && info[3].every((n) => n > 0));
  assert(
    info[5].every(
      (c, i) =>
        c.bytes > 0 && c.format.startsWith('audio/') && c.plays === (i === 0 ? 2 : 1) && !c.interrupted,
    ),
  );
  if (real) {
    assert(info[6] >= 2400000);
    await p.screenshot({ path: 'artifacts/phase5/screens/wall-review.png' });
  }
  assert.equal(trace.requests.length, before);
  assert.deepEqual(trace.models, []);
  assert.deepEqual(trace.errors, []);
  await shot('exam-review');
  if (!real && delta === 1) {
    let requests = 0;
    await p.route('**/api/english', async (r) => {
      requests++;
      assert.equal(await p.getAttribute('body', 'data-state'), 'analyzing');
      if (requests === 3) return r.fulfill({ status: 503 });
      return r.fulfill({
        json: {
          text: '',
          words: [],
          uncertain: [],
          confidence: null,
          wpm: null,
          fillers: null,
          gaps: null,
          metrics: { seconds: 0.5, quiet: [], pitch: null, volume: null, emphasis: null },
          feedback: null,
          task: { status: 'withheld', evidence: {}, grammar: [], style: [], signals: {}, silent: true },
        },
      });
    });
    await click('저장 답변 분석 · 15');
    await wait('저장 답변 분석 · 1');
    assert.equal(requests, 15);
    await click('저장 답변 분석 · 1');
    await state('review');
    assert.equal(requests, 16);
    console.log('PASS mocked post-exam analysis, isolated failure and single retry');
  }
}
try {
  if (real) await test(0, 12);
  else for (const delta of [-1, 0, 1]) await test(delta, delta === 1 ? 15 : 12);
  console.log('PASS');
} catch (e) {
  console.error(await p.locator('body').innerText());
  throw e;
} finally {
  await b.close();
}
