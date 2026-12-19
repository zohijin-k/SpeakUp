// Real learning journeys for TOEIC Speaking and OPIc on the disposable QA stack.
// Nothing is mocked: the browser records through MediaRecorder, the audio service transcribes with the
// local Whisper base model and the text review runs on local Ollama (qwen3:4b).
// The microphone is virtual: a Web Audio stream fed with synthetic speech from the Phase 5.1 sample set.
// No hardware device is opened, the browser is muted and no paid API is called.
//
// question → record → analyse → check transcript → core feedback → retry → compare → records → home
// node journey.mjs [toeic|opic|survey ...]
import { browser, setup, sample, hash, dir, assert, fs } from './kit.mjs';
const only = process.argv.slice(2);
const want = (name) => !only.length || only.includes(name);
const log = [];
const say = (...parts) => {
  const line = parts.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  log.push(line);
  console.log(line);
};
const clips = Object.fromEntries(['t20', 't09', 'o23', 'o04'].map((id) => [id, sample(id)]));
const b = await browser();
try {
  const { p, trace, root } = await setup(b);
  p.setDefaultTimeout(30000);
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.addInitScript((clips) => {
    // Virtual microphone. Each recording plays the clip named in localStorage.qaClip, starting shortly
    // after the recorder starts so that the first word is not cut.
    const prior = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const start = MediaRecorder.prototype.start;
    let ctx, out;
    // Counters persist across page loads of the journey.
    const count = (key) => localStorage.setItem('qa-' + key, String(Number(localStorage.getItem('qa-' + key) || 0) + 1));
    window.qa = {};
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (c.video) {
        count('video');
        return prior(c);
      }
      ctx = new AudioContext();
      out = ctx.createMediaStreamDestination();
      count('streams');
      return out.stream;
    };
    MediaRecorder.prototype.start = function (...args) {
      count('recordings');
      const name = localStorage.qaClip;
      if (ctx && name)
        ctx
          .decodeAudioData(Uint8Array.from(atob(clips[name]), (ch) => ch.charCodeAt(0)).buffer)
          .then((buffer) => {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(out);
            source.start(ctx.currentTime + 0.5);
            window.qa.playing = buffer.duration;
          });
      return start.apply(this, args);
    };
  }, Object.fromEntries(Object.entries(clips).map(([id, c]) => [id, c.encoded])));
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const use = (id) => p.evaluate((id) => localStorage.setItem('qaClip', id), id);
  const speak = async (id) => {
    // The whole clip plus a short tail.
    await p.waitForFunction(() => window.qa.playing > 0);
    await p.waitForTimeout((clips[id].r.auto.metrics.seconds + 1.6) * 1000);
  };
  const stores = () =>
    p.evaluate(async () => {
      const sha = async (blob) =>
        blob
          ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
              .map((x) => x.toString(16).padStart(2, '0'))
              .join('')
          : null;
      const toeic = await import('/src/toeic/store.ts');
      const opic = await import('/src/opic/store.ts');
      const t = [];
      for (const run of await toeic.list())
        for (const take of run.takes)
          t.push({
            run: run.id,
            created: run.created,
            q: take.question,
            auto: take.result?.text ?? null,
            state: take.result?.review?.state ?? null,
            regions: take.result?.review?.regions ?? [],
            confirmed: take.confirmed?.text ?? null,
            grammar: (take.confirmed?.task ?? take.result?.task)?.grammar?.length ?? null,
            bytes: take.bytes,
            sha: await sha(await toeic.audio(take.id).catch(() => null)),
          });
      const o = [];
      for (const run of await opic.list())
        for (const [i, a] of run.answers.entries())
          o.push({
            run: run.id,
            created: run.created,
            q: run.questions[i].question_id,
            auto: a.result?.text ?? null,
            state: a.result?.review?.state ?? null,
            regions: a.result?.review?.regions ?? [],
            confirmed: a.confirmed?.text ?? null,
            sha: await sha(await opic.audio(a.id).catch(() => null)),
          });
      return { toeic: t.sort((a, b) => a.created - b.created), opic: o.sort((a, b) => a.created - b.created) };
    });
  // A recording made by MediaRecorder carries no duration or cue index. Seeking must still work, because
  // "listen to this region again" depends on it.
  const seekable = (selector) =>
    p.evaluate(async (selector) => {
      const audio = document.querySelector(selector);
      audio.muted = true;
      audio.currentTime = 1.2;
      await audio.play();
      await new Promise((r) => setTimeout(r, 500));
      const at = audio.currentTime;
      audio.pause();
      audio.currentTime = 0;
      return { at: +at.toFixed(2), duration: String(audio.duration) };
    }, selector);
  // Clicking a marked word plays that region of the recording and stops after it.
  async function regionReplay(scope, player, regions) {
    const marks = await p.locator(scope + ' .spoken .unsure').count();
    if (!regions.length) {
      assert.equal(marks, 0);
      return 'no uncertain region in this real result';
    }
    assert(marks >= 1 && marks <= regions.length, 'marks ' + marks + ' regions ' + regions.length);
    const mark = p.locator(scope + ' .spoken .unsure').first();
    const from = Number(await mark.getAttribute('data-from'));
    const to = Number(await mark.getAttribute('data-to'));
    assert(regions.some((r) => Math.abs(r.start - from) < 0.01 && Math.abs(r.end - to) < 0.01));
    await p.evaluate((player) => (document.querySelector(player).muted = true), player);
    await mark.click();
    await p.waitForFunction((player) => !document.querySelector(player).paused, player);
    const at = await p.evaluate((player) => document.querySelector(player).currentTime, player);
    assert(at >= Math.max(0, from - 0.45) && at <= to + 0.5, 'seek ' + at + ' for ' + from + '–' + to);
    await p.waitForFunction((player) => document.querySelector(player).paused, player, { timeout: 8000 });
    const end = await p.evaluate((player) => document.querySelector(player).currentTime, player);
    assert(end <= to + 1.2, 'stopped at ' + end + ' after ' + to);
    return 'region ' + from + '–' + to + 's replayed from ' + at.toFixed(2) + 's, stopped at ' + end.toFixed(2) + 's';
  }
  const fits = () =>
    p.evaluate(
      () =>
        document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
    );
  const shot = (name) => p.screenshot({ path: dir + 'journey/' + name + '.jpg', quality: 80, type: 'jpeg' });
  fs.mkdirSync(dir + 'journey', { recursive: true });

  if (want('survey')) {
    // Mobile OPIc survey: choices, count, fixed primary action, back and re-entry.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(root + 'english.html?exam=opic');
    await p.waitForSelector('#interview .choices');
    await click('모의고사');
    await p.waitForSelector('.survey');
    for (const name of ['공원', '음악', '국내여행']) await p.getByLabel(name, { exact: true }).check();
    assert.equal(await p.locator('#picked').innerText(), '3개 선택');
    // The last choice is reached by scrolling the list only, and the primary action stays in view.
    await p.locator('input[name=topic]').last().scrollIntoViewIfNeeded();
    const foot = await p.locator('.foot .btn-primary').boundingBox();
    assert(foot.y + foot.height <= 844 && (await fits()));
    await click('난이도 선택');
    await p.waitForSelector('#interview .tiles');
    await p.goBack();
    await p.waitForSelector('.survey');
    const kept = () => p.$$eval('input[name=topic]:checked', (n) => n.map((x) => x.value));
    assert.deepEqual((await kept()).sort(), ['공원', '국내여행', '음악'].sort());
    say('PASS survey 390x844: 3 choices, count shown, primary in view, browser back keeps the choices');
    // Leaving through the local tabs and coming back keeps the unsaved choices in this visit.
    await click('주제별');
    await p.waitForSelector('#interview .choices');
    await click('모의고사');
    await p.waitForSelector('.survey');
    assert.equal((await kept()).length, 3);
    // Saved choices survive a reload; nothing is saved without the checkbox.
    await p.locator('#save-survey').check();
    await click('난이도 선택');
    await p.waitForSelector('#interview .tiles');
    await p.reload();
    await p.waitForSelector('#interview .choices');
    await click('관심 주제 설정');
    await p.waitForSelector('.survey');
    assert.deepEqual((await kept()).sort(), ['공원', '국내여행', '음악'].sort());
    await p.getByLabel('음악', { exact: true }).uncheck();
    await click('설정 적용');
    await p.waitForSelector('#interview .choices');
    assert.equal(await p.locator('.choices .option', { hasText: '관심 주제' }).count(), 2);
    await shot('survey-applied-390');
    say('PASS survey re-entry: tab round trip keeps the draft, saved survey restores after reload, edit applies to the topic list');
    await p.setViewportSize({ width: 1440, height: 900 });
  }

  if (want('toeic')) {
    await use('t20');
    await p.goto(root + 'toeic.html?question=s5q5&timed=false');
    await p.waitForSelector('.strip');
    assert.equal(await p.locator('.strip [aria-pressed=true]').innerText(), '5');
    await click('녹음 시작');
    await p.waitForSelector('body[data-state=answer]', { timeout: 60000 });
    await speak('t20');
    await shot('toeic-1-recording');
    await click('녹음 종료');
    const t0 = Date.now();
    await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
    let s = await stores();
    assert.equal(s.toeic.length, 1);
    const first = s.toeic[0];
    assert(first.auto && first.sha && first.bytes > 3000);
    say('toeic take 1', { seconds: Math.round((Date.now() - t0) / 1000), auto: first.auto, state: first.state, regions: first.regions, grammar: first.grammar });
    assert(await fits());
    // 1. What I said, 2. what to check, 3. the main feedback: in this order.
    const order = await p.$$eval('.review-flow > *', (n) => n.map((x) => x.className || x.tagName));
    assert.deepEqual(order.slice(0, 2), ['said', 'focus']);
    assert.equal((await p.locator('.said .spoken').innerText()).replace(/\s+/g, ' ').trim(), first.auto.trim());
    say('toeic seek', await seekable('.replay audio'));
    say('toeic', await regionReplay('#data', '.replay audio', first.regions));
    say('toeic headline', await p.locator('.focus h2').innerText());
    await shot('toeic-2-feedback');
    // Transcript check: listen, correct to what was actually said, and review again.
    await p.locator('#data').getByRole('button', { name: first.regions.length ? '녹음과 전사 확인' : '전사 수정', exact: true }).click();
    await p.waitForSelector('#data.confirm textarea');
    assert.equal(await p.inputValue('textarea'), first.auto);
    assert.equal(await p.locator('#data.confirm audio').count(), 1);
    await shot('toeic-3-confirm');
    await p.fill('textarea', clips.t20.r.text);
    const t1 = Date.now();
    await click('확인 후 분석');
    await p.getByText('확인한 전사', { exact: true }).first().waitFor({ timeout: 240000 });
    await p.waitForSelector('.review-flow .focus');
    s = await stores();
    assert.equal(s.toeic[0].confirmed, clips.t20.r.text);
    assert.equal(s.toeic[0].auto, first.auto, 'automatic transcript is preserved');
    assert.equal(s.toeic[0].sha, first.sha, 'recording is preserved');
    assert.equal(await p.locator('.said .unsure').count(), 0, 'a confirmed transcript carries no uncertainty marks');
    const headline = await p.locator('.focus h2').innerText();
    const flow = await p.locator('.review-flow').innerText();
    say('toeic confirmed', { seconds: Math.round((Date.now() - t1) / 1000), headline, grammar: s.toeic[0].grammar });
    // The same sentence is never listed twice as "my answer" and as a suggestion.
    const lines = flow.split('\n').map((x) => x.trim()).filter((x) => x.length > 12);
    assert.equal(lines.filter((x) => x === clips.t20.r.text).length, 1);
    await shot('toeic-4-confirmed');
    await click('전사');
    const both = await p.locator('#data').innerText();
    assert(both.includes(first.auto) && both.includes(clips.t20.r.text));
    // Retry the same question with a different answer.
    await click('피드백');
    await use('t09');
    await click('다시 연습');
    await p.waitForSelector('body[data-state=answer]', { timeout: 60000 });
    await speak('t09');
    await click('녹음 종료');
    await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
    s = await stores();
    assert.equal(s.toeic.length, 2);
    assert.deepEqual([s.toeic[0].sha, s.toeic[0].auto, s.toeic[0].confirmed], [first.sha, first.auto, clips.t20.r.text]);
    assert.notEqual(s.toeic[1].sha, first.sha);
    say('toeic take 2', { auto: s.toeic[1].auto, state: s.toeic[1].state, regions: s.toeic[1].regions, grammar: s.toeic[1].grammar });
    assert.match(await p.locator('.review-flow').innerText(), /같은 문항 답변 2개 비교/);
    await p.getByText(/같은 문항 답변 2개 비교/).click();
    await p.waitForSelector('#data.compare .pair audio');
    assert.equal(await p.locator('#data.compare .pair audio').count(), 2);
    // Both recordings are loaded and playable in the comparison.
    await p.waitForFunction(() => [...document.querySelectorAll('#data.compare .pair audio')].every((x) => x.readyState >= 1));
    say('toeic compare first take seek', await seekable('#data.compare .pair audio'));
    const compare = await p.locator('#data').innerText();
    assert(compare.includes('첫 시도') && compare.includes('최근 시도'));
    assert(compare.includes(clips.t20.r.text) && compare.includes(s.toeic[1].auto));
    assert(!/등급|점수 향상|향상되었/.test(compare), 'no grade or unmeasured improvement claim');
    say('toeic compare', await p.locator('#data .change').innerText().catch(() => '(no change line)'));
    await shot('toeic-5-compare');
    assert(await fits());
    // Records and home.
    await p.goto(root + 'toeic.html#history');
    await p.waitForSelector('.entry');
    assert.equal(await p.locator('.entry').count(), 2);
    await p.goto(root + 'dashboard.html');
    await p.waitForSelector('#recent-sessions button');
    assert.equal(await p.locator('#recent-sessions button').count(), 2);
    assert.match(await p.locator('#recent-sessions').innerText(), /질문 답변 · 5회 Q5/);
    await p.goto(root + 'home.html');
    await p.waitForSelector('#recent-practice[aria-busy=false]');
    assert.match(await p.locator('.home-grid').innerText(), /이어서 연습/);
    assert.match(await p.locator('#recent-practice').innerText(), /질문 답변 · 5회 Q5/);
    await shot('toeic-6-home');
    say('PASS toeic journey: 2 real recordings, 2 audio analyses and 1 confirmed-text review on local models; first take, its automatic transcript and audio unchanged; records and home show both');
  }

  if (want('opic')) {
    const before = (await stores()).opic.length;
    const question = await p.evaluate(async () =>
      (await (await fetch('/api/opic')).json()).find((q) => q.question_id === 'op-park-03'),
    );
    await use('o23');
    await p.goto(root + 'english.html?exam=opic');
    await p.waitForSelector('#interview .choices');
    await p.locator('.choices .option', { hasText: question.topic }).first().click();
    await p.locator('.choices .option', { hasText: question.subtopic }).first().click();
    await p.waitForSelector('body[data-state=ready]');
    await click('답변 녹음 시작');
    await p.waitForSelector('body[data-state=recording]');
    await speak('o23');
    await shot('opic-1-recording');
    await click('녹음 종료');
    await p.waitForSelector('#answer', { timeout: 30000 });
    // The recording is stored before any analysis.
    let s = await stores();
    assert.equal(s.opic.length, before + 1);
    const saved = s.opic.at(-1);
    assert(saved.sha && saved.auto === null);
    const t0 = Date.now();
    await click('저장 답변 분석 · 1');
    await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
    s = await stores();
    const first = s.opic.at(-1);
    assert.equal(first.sha, saved.sha);
    assert(first.auto);
    say('opic answer 1', { seconds: Math.round((Date.now() - t0) / 1000), auto: first.auto, state: first.state, regions: first.regions });
    assert(await fits());
    assert.equal((await p.locator('.said .spoken').innerText()).replace(/\s+/g, ' ').trim(), first.auto.trim());
    say('opic seek', await seekable('#answer'));
    say('opic', await regionReplay('#interview', '#answer', first.regions));
    say('opic headline', await p.locator('.focus h2').innerText());
    // The retry action stays on screen without scrolling the page.
    const retry = await p.getByText('같은 문항 다시 연습', { exact: true }).boundingBox();
    assert(retry.y + retry.height <= 900);
    await shot('opic-2-feedback');
    // Transcript can be edited even when nothing was marked uncertain.
    const editor = p.locator('details.editor');
    if ((await editor.getAttribute('open')) === null) await editor.locator('summary').click();
    assert.equal(await p.inputValue('#transcript'), first.auto);
    await p.fill('#transcript', clips.o23.r.text);
    const t1 = Date.now();
    await click('전사 확인 후 검토');
    await p.getByText('확인한 전사', { exact: true }).first().waitFor({ timeout: 240000 });
    s = await stores();
    assert.equal(s.opic.at(-1).confirmed, clips.o23.r.text);
    assert.equal(s.opic.at(-1).sha, first.sha);
    say('opic confirmed', { seconds: Math.round((Date.now() - t1) / 1000), headline: await p.locator('.focus h2').innerText() });
    await shot('opic-3-confirmed');
    // Retry the same question.
    await use('o04');
    await p.getByText('같은 문항 다시 연습', { exact: true }).click();
    await p.waitForSelector('body[data-state=ready]');
    await click('답변 녹음 시작');
    await p.waitForSelector('body[data-state=recording]');
    await speak('o04');
    await click('녹음 종료');
    await p.waitForSelector('#answer', { timeout: 30000 });
    await click('저장 답변 분석 · 1');
    await p.waitForSelector('.review-flow .focus', { timeout: 280000 });
    s = await stores();
    assert.equal(s.opic.length, before + 2);
    assert.deepEqual([s.opic.at(-2).sha, s.opic.at(-2).confirmed], [first.sha, clips.o23.r.text]);
    say('opic answer 2', { auto: s.opic.at(-1).auto, state: s.opic.at(-1).state, regions: s.opic.at(-1).regions });
    await p.waitForSelector('.pair #earlier');
    const pair = await p.locator('.pair').innerText();
    assert(pair.includes('이전 답변') && pair.includes('이번 답변'));
    assert(pair.includes(clips.o23.r.text) && pair.includes(s.opic.at(-1).auto));
    say('opic earlier seek', await seekable('#earlier'));
    await p.locator('.pair').scrollIntoViewIfNeeded();
    await shot('opic-4-compare');
    assert(await fits());
    await p.goto(root + 'english.html?exam=opic&records');
    await p.waitForSelector('#interview .line');
    assert.equal(await p.getByText('답변 확인', { exact: true }).count(), 2);
    await p.goto(root + 'dashboard.html');
    await p.waitForSelector('#recent-sessions button');
    assert.match(await p.locator('#recent-sessions').innerText(), new RegExp(question.topic));
    await p.goto(root + 'home.html');
    await p.waitForSelector('#recent-practice[aria-busy=false]');
    assert.match(await p.locator('#recent-practice').innerText(), new RegExp(question.topic));
    assert.match(await p.locator('#category').innerText(), /오픽/);
    await shot('opic-5-home');
    say('PASS opic journey: 2 real recordings, 2 audio analyses and 1 confirmed-text review on local models; first answer and audio unchanged; records and home show both');
  }
  const qa = await p.evaluate(() =>
    Object.fromEntries(['streams', 'recordings', 'video'].map((k) => [k, Number(localStorage.getItem('qa-' + k) || 0)])),
  );
  assert.equal(qa.video, 0, 'no camera request in either journey');
  assert.deepEqual(trace.errors, []);
  say('virtual microphone only', qa);
} finally {
  fs.writeFileSync(dir + 'evidence/journey' + (only.length ? '-' + only.join('-') : '') + '.log', log.join('\n') + '\n');
  await b.close();
}
