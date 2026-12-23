// Run after building apps/web. No application server, user account or microphone required.
import assert from 'node:assert/strict';
import { launch } from '../../phase1.1/tests/silent.mjs';

const browser = await launch();
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(5000);
  const base = 'http://127.0.0.1:18001/';
  const issues = [];
  p.on('pageerror', (e) => issues.push(e.message));
  const questions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((number) => ({
    id: 's1q' + number,
    set: 1,
    image: number === 3 ? 'photo-0.jpg' : undefined,
    sheet:
      number === 8
        ? {
            title: 'Forum',
            venue: 'Harbor Hall',
            date: 'May 12',
            rows: [
              ['9:00 AM', 'Welcome'],
              ['10:00 AM', 'Talk'],
              ['1:00 PM', 'Walk'],
              ['2:00 PM', 'Close'],
            ],
          }
        : undefined,
    number,
    topic: 'Practice',
    level: 'A',
    kind:
      number < 3
        ? 'read'
        : number < 5
          ? 'photo'
          : number < 8
            ? 'interview'
            : number < 11
              ? 'schedule'
              : 'opinion',
    prompt: number < 3 ? 'Our office opens at nine each morning.' : 'How do you get to work?',
    seconds: 30,
    prepare: 3,
    preview: 0,
    plays: 0,
    audio: null,
  }));
  const task = {
    status: 'withheld',
    checks: [],
    grammar: [],
    style: [],
    corrected: '',
    spoken: '',
    notes: [],
    repeated: [],
    reading: null,
    coverage: null,
    active: null,
  };
  const answer = {
    text: 'I goes to work. Every day.',
    words: [],
    gaps: [],
    uncertain: ['Every'],
    confidence: 0.75,
    wpm: 92,
    fillers: [],
    review: { state: 'localized', regions: [{ word: 'Every', start: 1, end: 1.2 }] },
    metrics: { seconds: 3, quiet: [], pitch: null, volume: null, emphasis: null },
    feedback: null,
    task,
  };
  const partial = {
    ...answer,
    task: {
      ...task,
      status: 'partial',
      grammar: [
        {
          source: 'I goes',
          replacement: 'I go',
          reason: 'I 뒤에 동사원형을 써요.',
          sentence: 'I goes to work.',
        },
      ],
    },
  };
  let edits = 0,
    analyses = 0;
  await p.route('**/*', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (!req.url().startsWith(base)) return route.abort();
    if (path === '/api/auth/me')
      return route.fulfill({ json: { user: { id: 'instant', display_name: 'Test' } } });
    if (path === '/api/toeic') return route.fulfill({ json: questions });
    if (path === '/api/english') {
      analyses++;
      return route.fulfill({ json: partial });
    }
    if (path === '/api/toeic/review') {
      edits++;
      return route.fulfill({
        json: {
          ...task,
          status: 'checked',
          coverage: true,
          checks: [{ label: '교통수단', quote: 'by bus' }],
        },
      });
    }
    if (path === '/toeic.html' || path.startsWith('/assets/')) {
      const file = 'services/audio-pipeline/app/static' + path;
      return route.fulfill({ path: file });
    }
    return route.abort();
  });
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  const primary = p.locator('#controls .btn-primary');
  const focus = p.locator('#data .review-flow > .focus:first-child');
  await p.goto(base + 'toeic.html');
  const guide = p.getByRole('dialog', { name: /20분.*11문항/ });
  await guide.waitFor();
  assert.equal(await guide.locator('tbody tr').count(), 5);
  assert.match(await guide.innerText(), /두 번/);
  await click('연습 화면으로');
  await p.goto(base + 'toeic.html');
  await p.locator('.guide-open').waitFor();
  assert.equal(await guide.count(), 0);
  await click('시험 안내');
  await guide.waitFor();
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    assert(
      await guide.evaluate(
        (d) => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    assert(await guide.locator('.guide-content').evaluate((d) => d.scrollWidth <= d.clientWidth));
  }
  await p.keyboard.press('Escape');
  await guide.waitFor({ state: 'hidden' });
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(base + 'toeic.html?question=s1q5&timed=false');
  await click('녹음 시작');
  await p.waitForSelector('[data-state=answer]');
  await p.waitForTimeout(1250);
  await click('녹음 종료');
  await focus.waitFor();
  assert.match(await focus.innerText(), /I go\b/);
  assert.equal(await primary.innerText(), '다음 문제');
  assert.equal(edits, 0);
  await primary.click();
  assert.match(await p.getByLabel('문항', { exact: true }).locator('option:checked').innerText(), /6번/);
  assert.equal(analyses, 1);
  const cases = [
    [1, { ...answer, text: 'Our office close at nine.' }, '이 구절'],
    [3, { ...answer, text: 'A woman is arranging flowers.' }, '세부 묘사'],
    [3, { ...answer, text: 'There are yellow flowers in the shop.' }, '인물과 동작'],
    [5, { ...answer, gaps: [[0.7, 2.6]] }, '1.9초'],
    [8, answer, '일정 이름'],
    [11, answer, '예시'],
    [5, { ...answer, text: '', review: { state: 'silent', regions: [] } }, '목소리'],
    [
      5,
      {
        ...answer,
        task: { ...task, status: 'checked', checks: [{ quote: null, label: '이유' }], coverage: false },
      },
      '이유',
    ],
    [5, partial, 'I go'],
  ];
  await p.evaluate(async (cases) => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('speakup-toeic-v1:instant');
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction(['runs', 'audio'], 'readwrite');
    const runs = tx.objectStore('runs');
    const req = runs.getAll();
    req.onsuccess = () => {
      const run = req.result[0];
      if (run.takes[0].confirmed) throw Error('Unexpected confirmation');
      for (const [i, [number, result]] of cases.entries()) {
        const take = { ...run.takes[0], question: 's1q' + number, result };
        runs.put({ ...run, id: 'sample' + i, questions: [take.question], takes: [take] });
      }
    };
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  }, cases);
  await p.setViewportSize({ width: 390, height: 844 });
  for (const [i, [, , expected]] of cases.entries()) {
    await p.goto(base + 'toeic.html?case=' + i + '#run=sample' + i);
    await focus.waitFor();
    assert((await focus.innerText()).includes(expected), await focus.innerText());
    assert.doesNotMatch(await p.locator('#data').innerText(), /전사부터 확인|전사를 먼저 확인/);
    assert.equal(await primary.innerText(), '다음 문제');
    assert(
      await primary.evaluate(
        (b) =>
          b.getBoundingClientRect().bottom <= innerHeight && b.getBoundingClientRect().right <= innerWidth,
      ),
    );
    assert.equal(edits, 0);
    const sample = p.locator('.model-answer');
    if (cases[i][0] === 3) {
      const expectedLine = i === 1 ? /holding the stems/ : /arranging a bouquet/;
      assert.match(await sample.locator('.spoken').innerText(), expectedLine);
      await sample.locator('summary').click();
      assert.match(await sample.locator('mark').innerText(), expectedLine);
      assert.match(await sample.locator('details').innerText(), /metal buckets/);
      assert.equal(await p.locator('.said .spoken').innerText(), cases[i][1].text);
    }
    if (cases[i][0] === 8) assert.match(await sample.innerText(), /on May 12 at Harbor Hall/);
    if (cases[i][0] === 11) assert.match(await sample.innerText(), /public parks/);
  }
  await click('전사 수정');
  await p.locator('textarea').fill('I get to work by bus.');
  await click('확인 후 분석');
  await focus.waitFor();
  assert.match(await focus.innerText(), /by bus/);
  assert.equal(edits, 1);
  await click('전사');
  assert.match(await p.locator('#data').innerText(), /I goes/);
  assert.deepEqual(issues, []);
  console.log(
    'PASS immediate feedback, next question, all five task types, silence, optional edit and original recording',
  );
} finally {
  await browser.close();
}
