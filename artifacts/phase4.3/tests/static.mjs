import { browser, setup } from './browser.mjs';
import assert from 'node:assert/strict';

const b = await browser();
try {
  for (const mode of ['voice', 'camera', 'avatar']) {
    const { p, trace } = await setup(b);
    await p.goto('http://127.0.0.1:18001/practice.html?project=빌드');
    await p.click('button[data-mode=' + mode + ']');
    await p.click('#btn-start:enabled');
    await p.waitForSelector('#btn-stop:enabled');
    const state = await p.evaluate(() => snapshot());
    assert.deepEqual(state.calls, [{ audio: true, video: mode !== 'voice' }]);
    assert.deepEqual(
      state.recorders.filter((x) => x !== 'mic'),
      mode === 'voice' ? [] : [mode + '+mic'],
    );
    if (mode === 'voice') {
      assert.deepEqual(trace.models, []);
      await p.click('#right-sidebar-toggle');
      await p.waitForSelector('.agent-bubble.is-user');
      await p.fill('#agent-chat-input', '제 발표 속도는 어떤가요?');
      const manual = p.waitForRequest(
        (r) => r.url().endsWith('/api/coach/agent-feedback') && r.postDataJSON().payload.manual,
      );
      await p.press('#agent-chat-input', 'Enter');
      const req = await manual;
      await p.click('#btn-pause');
      assert.equal(req.postDataJSON().context.gaze_fixation_ratio_avg, null);
      const reply = await (await req.response()).json();
      assert.equal(reply.evidence.intent, 'pace');
      await p.waitForFunction(
        (text) => document.querySelector('#agent-chat-feed').innerText.includes(text),
        reply.message,
      );
      console.log('PASS voice live Whisper + manual Agent', reply.evidence);
    }
    assert.deepEqual(trace.errors, []);
    console.log('PASS build', mode, state.recorders);
    await p.close();
  }
} finally {
  await b.close();
}
