// Records answers with the earlier OPIc drill exactly as an existing account did: through the Frontend V1
// source (b6305f3) served on 15176, with real local analysis, and keeps what that version stored as a
// fixture. The current source no longer records with this drill, so the fixture has to come from the
// baseline copy. Virtual microphone, muted browser, disposable QA stack.
// STAGE is fixed to the baseline on purpose.  node legacy-seed.mjs
import { browser, setup, mic, drills, legacyFile, dir, assert, fs } from './kit.mjs';
const b = await browser();
try {
  const { p, trace, root } = await setup(b, 'before');
  p.setDefaultTimeout(30000);
  await p.setViewportSize({ width: 1440, height: 900 });
  const voice = await mic(p, ['o23', 'o04', 'o17']);
  await p.goto(root + 'english.html?exam=opic&legacy');
  await p.waitForSelector('#listen');
  const record = async (clip) => {
    await p.waitForSelector('[data-state=ready]');
    await voice.use(clip);
    await p.click('#actions button');
    await p.waitForSelector('[data-state=recording]');
    await voice.speak(clip);
    await p.click('#actions button');
    await p.waitForSelector('[data-state=pending]');
  };
  const analyse = async () => {
    await p.click('#actions .btn-primary');
    await p.waitForSelector('[data-state=results]', { timeout: 240000 });
  };
  // Two analysed answers on the two questions, then one recording left without feedback.
  await record('o23');
  await analyse();
  await p.getByRole('button', { name: '다음 문항', exact: true }).click();
  await record('o04');
  await analyse();
  await p.getByRole('button', { name: '다음 문항', exact: true }).click();
  await record('o17');
  const items = await drills(p);
  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((x) => [x.exam, !!x.result]),
    [['opic', true], ['opic', true], ['opic', false]],
  );
  assert.deepEqual(trace.errors, []);
  fs.writeFileSync(legacyFile, JSON.stringify({ source: 'b6305f3', items }));
  const line =
    'PASS legacy fixture from b6305f3 ' +
    JSON.stringify(items.map((x) => ({ q: x.question, title: x.title, text: x.result?.text ?? null, bytes: atob(x.audio).length, sha: x.sha.slice(0, 12) }))) +
    ' ' +
    JSON.stringify(await voice.counts());
  console.log(line);
  fs.writeFileSync(dir + 'evidence/legacy-seed.log', line + '\n');
} finally {
  await b.close();
}
