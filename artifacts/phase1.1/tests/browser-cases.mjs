import { launch } from './silent.mjs';
import assert from 'node:assert/strict';
const b = await launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'],
});
const base = 'http://127.0.0.1:15175/';
try {
  const p = await (await b.newContext()).newPage();
  p.setDefaultTimeout(40000);
  await p.route('https://**/*', (r) => {
    const name = r.request().url().split('/').pop();
    if (name.endsWith('.task') || name.startsWith('vision_wasm_'))
      return r.fulfill({
        path: (name.endsWith('.task') ? '.venv/' : 'apps/web/node_modules/@mediapipe/tasks-vision/wasm/') + name,
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    return r.abort();
  });
  await p.goto(base + 'create-project.html');
  await p.evaluate(async () => {
    const api = await import('/src/app-api.ts');
    await api.signupUser(crypto.randomUUID() + '@example.test', crypto.randomUUID(), 'cases');
  });
  await p.reload();
  const result = await p.evaluate(async () => {
    const pr = await import('/src/project-store.ts');
    const proj = pr.createProject('account A only');
    const T = await import('/src/agent/triggers.ts'),
      r = new T.SpeechRateTrigger(),
      s = new T.SilenceTrigger(),
      g = new T.GazeTrigger(),
      f = new T.FillerTrigger(),
      m = new T.MotionAbsenceTrigger(),
      a = new T.SmileAbsenceTrigger();
    r.addUtterance('word '.repeat(21), 2);
    const x = {
      head_yaw_deg: 24,
      smile_intensity: 0,
      hand_velocity_max: 0,
      expression_change_rate: 0,
      hand_gesture_freq: 0,
    };
    const events = [
      s.evaluate(6, 6),
      s.evaluate(7, 7),
      g.evaluate(x, 0),
      g.evaluate(x, 7),
      a.evaluate(x, 7),
      m.evaluate(x, 7),
      r.evaluate(2),
      f.evaluate(5, 3),
      new T.ContentTrigger().evaluate('이 발표는 어떤가요?', 1),
    ];
    return {
      events: events.filter(Boolean).map((e) => e.kind),
      project: pr.getCurrentProject().id === proj.id,
      english: T.countFillers('um uh like you know'),
    };
  });
  assert.equal(new Set(result.events).size, 7);
  assert.ok(result.project);
  console.log('PASS trigger boundary and project', result);
  await p.addInitScript(() => {
    if (location.search.includes('denied'))
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('denied', 'NotAllowedError');
      };
    window.SpeechRecognition = class {
      start() {
        window.qa = this;
        this.onstart();
      }
      stop() {}
      abort() {}
    };
    speechSynthesis.speak = (u) => {
      window.spoken = [u.lang, u.text];
    };
  });
  await p.goto(base + 'practice.html?project=denied');
  await p.waitForFunction(() => document.querySelector('#status').innerText.includes('권한이 거부'));
  console.log('PASS denied permission hint');
  const requests = [];
  await p.route('**/api/coach/agent-feedback', async (r) => {
    requests.push(r.request().postDataJSON().payload);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return r.fulfill({ json: { message: '모의 코칭입니다.', tone: 'nudge' } });
  });
  await p.goto(base + 'practice.html?project=case');
  await p.waitForSelector('#btn-start:enabled');
  await p.click('#agent-voice-toggle');
  await p.click('#btn-start');
  await p.waitForFunction(() => window.qa);
  await p.evaluate(() => {
    window.qa.onresult({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: '제 발표 속도는 어떤가요?', confidence: 0.9 }, length: 1 }],
    });
    for (let i = 0; i < 2; i++) {
      document.querySelector('#agent-chat-input').value = '또 다른 질문입니다';
      document.querySelector('#agent-chat-form').requestSubmit();
    }
  });
  await p.waitForTimeout(1500);
  console.log(
    'voice',
    requests,
    await p.innerText('#agent-chat-feed'),
    await p.getAttribute('#agent-voice-toggle', 'aria-pressed'),
  );
  await p.waitForFunction(() => window.spoken);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((x) => x.manual));
  console.log(
    'PASS injected speech and duplicate manual question',
    requests,
    await p.evaluate(() => window.spoken),
  );
  const tab = await p.context().newPage();
  await tab.route('https://**/*', (r) => r.abort());
  await tab.goto(base + 'create-project.html');
  await tab.waitForSelector('#logout-btn:not([hidden])');
  await tab.click('#logout-btn');
  await p.waitForURL('**/create-project.html');
  await tab.waitForSelector('#signup-btn:enabled');
  await tab.evaluate(async () => {
    const api = await import('/src/app-api.ts');
    await api.signupUser(crypto.randomUUID() + '@example.test', crypto.randomUUID(), 'B');
  });
  await tab.reload();
  assert.equal(
    await tab.evaluate(async () =>
      (await import('/src/project-store.ts')).getProjects().some((s) => s.name === 'account A only'),
    ),
    false,
  );
  console.log('PASS logout cleared other tab and projects isolated');
} finally {
  await b.close();
}
