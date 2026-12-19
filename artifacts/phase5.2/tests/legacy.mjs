// Earlier OPIc drill after the Phase 5.2 final review: saved answers stay available for replay and review,
// new OPIc practice starts in the current workspace, and stored data is left as it was.
// The account is filled with answers that the Frontend V1 source (b6305f3) really stored (legacy-seed.mjs).
// The earlier TOEIC Speaking drill shares the same page code and must still record: it is checked last.
// Real local analysis (Whisper base, Ollama qwen3:4b), virtual microphone, muted browser, disposable stack.
// node legacy.mjs
import { browser, setup, mic, seedLegacy, drills, dir, assert, fs } from './kit.mjs';
const log = [];
const say = (...parts) => {
  const line = parts.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  log.push(line);
  console.log(line);
};
const b = await browser();
try {
  const { p, trace, root } = await setup(b);
  p.setDefaultTimeout(30000);
  await p.setViewportSize({ width: 1440, height: 900 });
  const voice = await mic(p, ['t09', 't20']);
  await p.goto(root + 'home.html');
  const fixture = await seedLegacy(p);
  const [park, trip, waiting] = fixture;
  const names = () => p.locator('#actions button').allInnerTexts();
  const state = () => p.getAttribute('body', 'data-state');
  const id = () => new URL(p.url()).searchParams.get('id');
  const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  // No control of the earlier OPIc drill starts a recording any more.
  const closed = async () => {
    for (const name of ['녹음 시작', '실전 시작', '다시 연습', '다음 문항'])
      assert.equal(await p.getByRole('button', { name, exact: true }).count(), 0, name);
    assert.equal(await p.locator('#policy').isVisible(), false);
    assert.equal(await p.locator('#listening').isVisible(), false);
  };

  // 1. The way in: the OPIc home names saved answers, not practice, and opens the latest one.
  await p.goto(root + 'english.html?exam=opic');
  await p.waitForSelector('#earlier-drill:visible');
  assert.equal(await p.innerText('#earlier-drill'), '이전 방식 저장 답변 3개');
  await p.click('#earlier-drill');
  await p.waitForSelector('[data-state=pending] audio');
  assert.equal(id(), waiting.id);
  assert.deepEqual(await names(), ['새 연습', '피드백 요청']);
  await closed();
  same(await drills(p), fixture);
  say('PASS entry: link reads “이전 방식 저장 답변 3개”, opens the latest saved answer, stored answers identical to the b6305f3 fixture');

  // 2. A recording that never got feedback can still get it. A failed request keeps the recording.
  await p.route('**/api/english', (r) => r.fulfill({ status: 503 }), { times: 1 });
  await p.click('#actions .btn-primary');
  await p.waitForSelector('#notice:text("Whisper")');
  await p.reload();
  await p.waitForSelector('[data-state=pending] audio');
  same(await drills(p), fixture);
  await p.click('#actions .btn-primary');
  await p.waitForSelector('[data-state=results]', { timeout: 240000 });
  await closed();
  let stored = await drills(p);
  same(stored.slice(0, 2), fixture.slice(0, 2));
  assert.equal(stored[2].sha, waiting.sha);
  assert.equal(stored[2].created, waiting.created);
  assert(stored[2].result.text.length > 10);
  say('PASS saved recording: 503 keeps it, reload keeps it, real analysis adds the result', { text: stored[2].result.text, sha: stored[2].sha.slice(0, 12) }, 'other answers unchanged');

  // 3. An answer analysed by the earlier version: transcript, three tabs, replay with seeking.
  await p.goto(root + 'english.html?exam=opic&id=' + park.id);
  await p.waitForSelector('[data-state=results] #data .answer-text');
  assert.equal(await p.innerText('#data .answer-text p'), park.result.text);
  assert.equal(await p.innerText('#notice'), '이전 방식으로 저장한 답변');
  await p.getByRole('button', { name: '다른 답변', exact: true }).waitFor();
  assert.deepEqual(await names(), ['다른 답변', '새 연습']);
  await closed();
  for (const tab of ['text', 'signals', 'coach']) {
    await p.click('#tabs [data-tab=' + tab + ']');
    assert((await p.innerText('#data')).trim().length > 20, tab);
  }
  const seek = await p.evaluate(async () => {
    const audio = document.querySelector('#player audio');
    if (audio.readyState < 1) await new Promise((r) => (audio.onloadedmetadata = r));
    audio.muted = true;
    audio.currentTime = 1.2;
    await audio.play();
    await new Promise((r) => setTimeout(r, 450));
    audio.pause();
    return { at: Number(audio.currentTime.toFixed(2)), duration: String(audio.duration) };
  });
  assert(seek.at > 1.2 && seek.at < 2.6);
  say('PASS saved answer: transcript of the earlier analysis shown, tabs render, replay seeks', seek);

  // 4. Moving between saved answers, and the old addresses.
  const seen = [id()];
  for (let i = 0; i < 3; i++) {
    await p.getByRole('button', { name: '다른 답변', exact: true }).click();
    await p.waitForFunction((last) => new URL(location.href).searchParams.get('id') !== last, seen.at(-1));
    await p.getByRole('button', { name: '다른 답변', exact: true }).waitFor();
    assert.equal(await state(), 'results');
    seen.push(id());
  }
  assert.equal(new Set(seen).size, 3);
  assert.equal(seen[3], seen[0]);
  await p.goto(root + 'english.html?exam=opic&legacy');
  await p.waitForSelector('[data-state=results]');
  assert.equal(id(), waiting.id);
  await closed();
  await p.goto(root + 'english.html?exam=opic&question=trip');
  await p.waitForSelector('[data-state=results]');
  assert.equal(id(), trip.id);
  await closed();
  await p.goto(root + 'english.html?exam=opic&id=missing');
  await p.waitForSelector('[data-state=error]');
  assert.equal(await p.innerText('#notice'), '이 계정에서 답변을 찾지 못했습니다.');
  assert.deepEqual(await names(), ['오픽 연습으로']);
  say('PASS navigation: three saved answers in turn, &legacy opens the latest, &question opens that question, unknown id explains and offers the workspace');

  // 5. New practice goes to the current OPIc workspace from every place that offered the earlier drill.
  await p.goto(root + 'english.html?exam=opic&id=' + trip.id);
  await p.waitForSelector('[data-state=results]');
  await p.getByRole('button', { name: '새 연습', exact: true }).click();
  await p.waitForSelector('#interview .choices');
  assert.equal(new URL(p.url()).search, '?exam=opic');
  await p.goto(root + 'dashboard.html');
  await p.waitForSelector('#reports');
  await p.waitForSelector('#retry[href]:visible');
  assert.equal(await p.getAttribute('#retry', 'href'), 'english.html?exam=opic');
  assert.equal(await p.getAttribute('#open', 'href'), 'english.html?exam=opic&id=' + waiting.id);
  const links = async () =>
    p.evaluate(() => [...document.querySelectorAll('a[href*="english.html"]')].filter((a) => !a.closest('.site-nav')).map((a) => a.getAttribute('href')));
  const records = await links();
  assert(records.includes('english.html?exam=opic&id=' + waiting.id), JSON.stringify(records));
  assert(records.includes('english.html?exam=opic'));
  assert(!records.some((h) => h.includes('question=')));
  assert.equal(await p.locator('#reports').getByText('오픽').count() >= 3, true);
  await p.goto(root + 'home.html');
  await p.waitForSelector('#recent-practice[aria-busy=false]');
  const home = {
    action: await p.getAttribute('#home-action', 'href'),
    previous: await p.getAttribute('#previous', 'href'),
    note: await p.innerText('#description'),
  };
  assert.equal(home.action, 'english.html?exam=opic');
  assert.equal(home.previous, 'english.html?exam=opic&id=' + waiting.id);
  assert.equal(home.note, '이전 방식 답변 · 새 연습은 오픽 연습에서 이어집니다.');
  assert.deepEqual(await voice.counts(), { streams: 0, recordings: 0, video: 0 });
  stored = await drills(p);
  assert.equal(stored.length, 3);
  assert.deepEqual(stored.map((x) => x.sha), fixture.map((x) => x.sha));
  say('PASS new practice: “새 연습”, records and home lead to the current workspace; saved answers still listed and opened', home, 'microphone never opened');
  assert.deepEqual(trace.errors, []);

  // 6. Another account: no link, no access to the first account's answers, old addresses lead to the workspace.
  const other = await setup(b);
  const q = other.p;
  await q.setViewportSize({ width: 1440, height: 900 });
  await q.goto(other.root + 'english.html?exam=opic');
  await q.waitForSelector('#interview .choices');
  await q.waitForTimeout(600);
  assert.equal(await q.locator('#earlier-drill').isVisible(), false);
  for (const path of ['english.html?exam=opic&legacy', 'english.html?exam=opic&question=park']) {
    await q.goto(other.root + path);
    await q.waitForSelector('#interview .choices');
    assert.equal(new URL(q.url()).search, '?exam=opic');
  }
  await q.goto(other.root + 'english.html?exam=opic&id=' + park.id);
  await q.waitForSelector('[data-state=error]');
  assert.equal(await q.innerText('#notice'), '이 계정에서 답변을 찾지 못했습니다.');
  assert.deepEqual(await drills(q), []);
  assert.deepEqual(other.trace.errors, []);
  await q.context().close();
  say('PASS other account: no link, earlier addresses open the current workspace, the first account’s answer is not readable');

  // 7. The earlier TOEIC Speaking drill is not part of this change and still records.
  await p.goto(root + 'english.html?exam=toeic');
  await p.waitForSelector('[data-state=ready]');
  assert.deepEqual(await names(), ['녹음 시작']);
  await voice.use('t09');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=recording]');
  await voice.speak('t09');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=pending] audio');
  assert.deepEqual(await names(), ['다시 연습', '피드백 요청']);
  await p.route('**/api/english', (r) => r.fulfill({ status: 503 }), { times: 1 });
  await p.click('#actions .btn-primary');
  await p.waitForSelector('#notice:text("Whisper")');
  await p.reload();
  await p.waitForSelector('[data-state=pending] audio');
  await p.click('#actions .btn-primary');
  await p.waitForSelector('[data-state=results]', { timeout: 240000 });
  assert.deepEqual(await names(), ['다음 문항', '다시 연습']);
  await p.getByRole('button', { name: '다시 연습', exact: true }).click();
  await p.waitForSelector('[data-state=ready]');
  // One timed question at real time: 45 seconds to prepare, then the answer.
  await p.click('#timed');
  await voice.use('t20');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=preparing]');
  await p.waitForSelector('[data-state=recording]', { timeout: 60000 });
  await voice.speak('t20');
  await p.click('#actions button');
  await p.waitForSelector('[data-state=results]', { timeout: 240000 });
  stored = await drills(p);
  assert.equal(stored.length, 5);
  assert.deepEqual(stored.slice(0, 3).map((x) => x.sha), fixture.map((x) => x.sha));
  assert.deepEqual(stored.slice(3).map((x) => [x.exam, !!x.result]), [['toeic', true], ['toeic', true]]);
  assert.deepEqual(await voice.counts(), { streams: 2, recordings: 2, video: 0 });
  assert.deepEqual(trace.errors, []);
  say('PASS earlier TOEIC drill unchanged: free and timed recording, 503 and reload recovery, real analysis', stored.slice(3).map((x) => x.result.text), await voice.counts());
} finally {
  fs.writeFileSync(dir + 'evidence/legacy.log', log.join('\n') + '\n');
  await b.close();
}
