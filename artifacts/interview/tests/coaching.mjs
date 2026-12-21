import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from '../../../apps/web/node_modules/typescript/lib/typescript.js';
const source = async (name) => {
  const js = ts.transpile(fs.readFileSync('apps/web/src/agent/' + name + '.ts', 'utf8'), {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  });
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};
const { AgentDispatcher } = await source('dispatcher');
const { SilenceTrigger } = await source('triggers');
const silence = new SilenceTrigger();
const fires = [];
for (let t = 1; t <= 200; t++) {
  const e = silence.evaluate(t % 100, t);
  if (e) fires.push(t);
}
console.log('two extended pauses, triggers', JSON.stringify(fires));
const feedback = [];
const errors = [];
const automatic = (t) => ({ kind: 'speech_rate', t, payload: { wpm: 205 } });
const manual = (t) => ({ kind: 'content', t, payload: { manual: true, segment: '어떻게 연습하나요?' } });
const dispatcher = new AgentDispatcher({
  sessionId: 'test',
  scenario: 'presentation',
  situation: '',
  focusGoals: ['말 속도'],
  getContext: () => ({}),
  onFeedback: (m) => feedback.push(m),
  onError: (m) => errors.push(m),
});
const statuses = [429, 504, 502, 200, 504];
globalThis.fetch = async () => {
  return Response.json({ message: '연습', tone: 'nudge' }, { status: statuses.shift() });
};
const finish = () => new Promise((resolve) => setImmediate(resolve));
for (const [i, event] of [automatic(10), automatic(20), manual(21), automatic(40), automatic(55)].entries()) {
  assert.ok(dispatcher.submit(event));
  await finish();
  assert.equal(errors.length, [1, 1, 2, 2, 3][i]);
}
assert.deepEqual(fires, [7, 107]);
assert.equal(errors.length, 3);
assert.equal(errors[0], errors[2]);
assert.notEqual(errors[0], errors[1]);
assert.deepEqual(feedback, ['연습']);
let reject, complete;
globalThis.fetch = () =>
  new Promise((_, fail) => {
    reject = fail;
  });
assert.ok(dispatcher.submit(manual(65)));
dispatcher.reset();
globalThis.fetch = () =>
  new Promise((resolve) => {
    complete = resolve;
  });
assert.ok(dispatcher.submit(manual(66)));
reject(new Error('old'));
await finish();
assert.equal(dispatcher.submit(manual(67)), false);
assert.equal(errors.length, 3);
complete(Response.json({ message: '새 응답' }));
await finish();
assert.deepEqual(feedback, ['연습', '새 응답']);
console.log('PASS busy / timeout / manual / recovery / late rejected reply after reset');
