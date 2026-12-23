import { monitor, updateDial } from './practice/dial';
import { visit } from './preferences';
import { getActiveUser } from './app-api';
import { analysis, save, load, historyList, type Attempt } from './drills';
import { review } from './english-review';
import { requestDevices, deviceError } from './practice/devices';
import { record } from './recorder/canvas-record';
import { playable } from './playback';

interface Policy {
  label: string;
  prepare: number;
  limit: number | null;
  items: { id: string; title: string; prompt: string; scaffold: string }[];
}
type State =
  | 'ready'
  | 'permission'
  | 'preparing'
  | 'starting'
  | 'recording'
  | 'ending'
  | 'pending'
  | 'evaluating'
  | 'results'
  | 'error';
const params = new URLSearchParams(location.search);
const exam = params.get('exam') === 'opic' ? 'opic' : 'toeic';
// The earlier OPIc drill only shows answers that were saved with it: replay, feedback, and feedback for a
// recording that never got one. New OPIc practice starts in the current OPIc workspace.
const archive = exam === 'opic';
const workspace = 'english.html?exam=opic';
const el = (id: string) => document.getElementById(id)!;
const actions = el('actions'),
  data = el('data'),
  notice = el('notice'),
  tabs = el('tabs');
const narration = new Audio();
const listen = el('listen');
const reveal = el('reveal');
function stopQuestion() {
  narration.pause();
  narration.removeAttribute('src');
  narration.load();
  listen.textContent = '질문 듣기';
}
narration.onended = stopQuestion;
listen.onclick = async () => {
  if (state !== 'ready' || timed || exam !== 'opic') return;
  if (narration.hasAttribute('src')) return stopQuestion();
  narration.src = '/opic/' + encodeURIComponent(question().id) + '.mp3';
  listen.textContent = '듣기 중지';
  try {
    await narration.play();
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    stopQuestion();
    notice.textContent = '질문 음원을 재생하지 못했어요. 질문을 읽고 답해 주세요.';
  }
};
reveal.onclick = () => {
  const concealed = reveal.getAttribute('aria-pressed') !== 'true';
  reveal.setAttribute('aria-pressed', String(concealed));
  reveal.textContent = concealed ? '질문 보기' : '질문 가리기';
  el('prompt').textContent = concealed ? '질문을 듣고 한 장면을 떠올려 보세요.' : question().prompt;
};
const player = new Audio();
player.controls = true;
let state: State = 'ready',
  policy: Policy,
  index = 0,
  timed = false;
let active: AbortController | undefined,
  writer: ReturnType<typeof record>,
  ticker = 0;
const question = () => policy.items[index];
function button(label: string, handler: () => void, primary = false) {
  const b = document.createElement('button');
  b.className = primary ? 'btn btn-primary' : 'btn btn-ghost';
  b.textContent = label;
  b.onclick = handler;
  actions.append(b);
  return b;
}
function transition(next: State, message: string) {
  stopQuestion();
  el('listening').hidden = exam !== 'opic' || next !== 'ready' || timed;
  reveal.setAttribute('aria-pressed', 'false');
  reveal.textContent = '질문 가리기';
  state = next;
  document.body.dataset.state = state;
  notice.textContent = message;
  el('state').textContent =
    next === 'recording' ? '녹음 중' : next === 'ready' ? '대기 중' : message.split(' · ')[0];
  el('player').replaceChildren();
  actions.replaceChildren();
  data.replaceChildren();
  tabs.hidden = next !== 'results';
  el('policy').hidden = next !== 'ready';
  el('items')
    .querySelectorAll('button')
    .forEach((b, i) => {
      b.disabled = state !== 'ready';
      b.setAttribute('aria-pressed', String(i === index));
    });
  el('prompt').textContent =
    timed && ['ready', 'permission'].includes(state) ? '시작하면 질문이 공개됩니다.' : question().prompt;
}
function release() {
  clearInterval(ticker);
  active?.abort();
  active = undefined;
}
function reset(position = index) {
  loaded = undefined;
  player.pause();
  if (player.src) URL.revokeObjectURL(player.src);
  player.removeAttribute('src');
  index = position;
  visit(exam === 'opic' ? 'opic' : 'toeic');
  history.replaceState(null, '', '?' + new URLSearchParams({ exam, question: question().id }));
  updateDial(0, 0, '답변 시간');
  transition('ready', '마이크만 사용 · 녹음과 결과는 이 브라우저에 저장됩니다.');
  el('drill').setAttribute('aria-pressed', String(!timed));
  el('timed').setAttribute('aria-pressed', String(timed));
  const timing = policy.limit
    ? '준비 ' + policy.prepare + '초 후 자동 녹음 · 답변 ' + policy.limit + '초'
    : '준비 없이 녹음 · 직접 종료';
  const title = document.createElement('h2');
  title.textContent = timed ? '한 문항 진행 방식' : '녹음 안내';
  const description = document.createElement('p');
  description.textContent =
    (timed
      ? timing + '\n종료 후에만 피드백을 제공합니다.'
      : '원하는 만큼 생각한 후 녹음하세요. 답변을 마치면 피드백을 요청할 수 있습니다.') +
    (!timed || !policy.limit ? '\n앱의 녹음 한도는 10분입니다.' : '');
  if (exam !== 'opic') data.append(title, description);
  else
    notice.textContent = timed
      ? '한 문항 · 바로 녹음 후 직접 종료 · 최대 10분'
      : '마이크로 녹음 · 최대 10분 · 이 브라우저에 저장';

  if (!timed) {
    const hint = document.createElement('details'),
      summary = document.createElement('summary');
    summary.textContent = '답변 틀 보기';
    hint.append(summary, question().scaffold);
    data.append(hint);
  }
  button(timed ? '실전 시작' : '녹음 시작', start, true);
}
function fail(error: unknown) {
  release();
  transition('error', deviceError(error, 'voice'));
  button('다시 준비', () => reset(), true);
}
function countdown(seconds: number, done: () => void, elapsed = false) {
  const start = performance.now();
  const update = () => {
    const passed = Math.floor((performance.now() - start) / 1000);
    updateDial(
      elapsed ? passed : seconds - passed,
      seconds,
      state === 'preparing' ? '준비 시간' : '답변 시간',
    );
    if (passed >= seconds) {
      clearInterval(ticker);
      done();
    }
  };
  ticker = window.setInterval(update, 100);
  update();
}
async function start() {
  if (state !== 'ready' || archive) return;
  transition('permission', '마이크 연결 중');
  const session = (active = new AbortController());
  try {
    const { mic } = await requestDevices('voice', session.signal, () =>
      fail(new Error('마이크 연결이 끊겼습니다.')),
    );
    function begin() {
      if (session.signal.aborted) return;
      transition('starting', '녹음 시작 중');
      try {
        writer = record({ mode: 'voice' }, mic, session.signal, fail);
        monitor(mic, session.signal);
        transition('recording', '녹음 중');
        data.textContent = timed ? '답변을 마치면 종료하세요.' : '녹음을 끝낸 후 내 답변을 들을 수 있습니다.';
        button('답변 종료', finish, true);
        const limit = timed ? policy.limit : null;
        countdown(limit ?? 600, finish, !limit);
      } catch (e) {
        fail(e);
      }
    }
    if (timed && policy.prepare) {
      transition('preparing', '준비 중 · 시간이 끝나면 녹음이 시작됩니다.');
      button('취소', () => {
        release();
        reset();
      });
      countdown(policy.prepare, begin);
    } else begin();
  } catch (e) {
    if (!session.signal.aborted) fail(e);
  }
}
async function finish() {
  if (state !== 'recording') return;
  clearInterval(ticker);
  transition('ending', '녹음 저장 중');
  const session = active!;
  try {
    const { media } = await writer.finish();
    if (session.signal.aborted) return;
    release();
    const item: Attempt = {
      id: crypto.randomUUID(),
      exam,
      question: question().id,
      title: policy.label + ' · ' + question().title,
      created: Date.now(),
      audio: media,
    };
    await persist(item);
  } catch (e) {
    if (!session.signal.aborted) fail(e);
  }
}
async function persist(item: Attempt) {
  try {
    await save(item);
    history.replaceState(null, '', '?exam=' + exam + '&id=' + item.id);
    if (item.result) show(item);
    else if (timed) await evaluate(item);
    else pending(item);
  } catch {
    transition('error', '저장 공간을 확인하세요. 이 화면에서 다시 저장할 수 있습니다.');
    button('저장 재시도', () => persist(item), true);
  }
}
let loaded: Attempt | undefined;
async function playback(item: Attempt) {
  loaded = item;
  el('player').replaceChildren(player);
  const sound = await playable(item.audio);
  // Another answer or a new practice may have replaced this one meanwhile.
  if (loaded !== item) return;
  if (player.src) URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(sound);
}
function pending(item: Attempt, message = '녹음이 저장됐습니다.') {
  transition('pending', message);
  void playback(item);
  if (archive) button('새 연습', () => location.assign(workspace));
  else button('다시 연습', () => reset());
  button('피드백 요청', () => evaluate(item), true);
}
async function evaluate(item: Attempt) {
  transition('evaluating', '음성과 답변 분석 중');
  player.pause();
  const form = new FormData();
  form.append('owner', getActiveUser()!.id);
  form.append('audio', item.audio, 'answer.webm');
  form.append('question', item.question);
  try {
    const response = await fetch('/api/english', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(240000),
    });
    if (!response.ok) throw Error(String(response.status));
    item.result = analysis.parse(await response.json());
    await persist(item);
  } catch (error) {
    pending(
      item,
      error instanceof Error && error.message === '503'
        ? '로컬 Whisper 설정을 확인해 주세요.'
        : '분석 실패 · 녹음은 보관했습니다. 다시 요청해 주세요.',
    );
  }
}
async function retryModel(item: Attempt) {
  const retry = item.result!.feedback!.retry!;
  const form = new FormData();
  form.append('question', item.question);
  form.append('text', retry.text);
  form.append('token', retry.token);
  transition('evaluating', '기존 전사로 AI 근거 확인 중');
  try {
    const response = await fetch('/api/english/retry', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(35000),
    });
    if (!response.ok) throw Error(String(response.status));
    const feedback = analysis.shape.feedback.parse(await response.json());
    await persist({ ...item, result: { ...item.result!, feedback } });
  } catch (e) {
    show(item);
    notice.prepend(
      e instanceof Error && e.message === '403' ? '근거가 만료됐습니다. ' : '기존 결과를 유지했습니다. ',
    );
    if (e instanceof Error && e.message === '403') {
      notice.replaceChildren(
        '근거 만료 · ',
        button('녹음 재분석', () => evaluate(item)),
      );
    }
  }
}
let shown = '';
function show(item: Attempt) {
  shown = item.id;
  transition('results', archive ? '이전 방식으로 저장한 답변' : '이 브라우저에 저장됨');
  void playback(item);
  const controls = tabs.querySelectorAll('button');
  controls.forEach(
    (b) =>
      (b.onclick = () => {
        controls.forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        const result = item.result!;
        review(result, b.dataset.tab!);
        if (b.dataset.tab === 'coach' && result.feedback) {
          const answer = document.createElement('section');
          answer.className = 'answer-text';
          const title = document.createElement('h2');
          title.textContent = '내 답변 · 자동 전사';
          const text = document.createElement('p');
          text.textContent = result.text || '인식된 발화 없음';
          answer.append(title, text);
          data.prepend(answer);
        }
      }),
  );
  controls[0].click();
  if (item.result?.feedback?.retry) {
    const retry = button('AI 재시도', () => retryModel(item));
    notice.replaceChildren(retry);
  }
  if (archive) {
    void others(item);
    button('새 연습', () => location.assign(workspace), true);
    return;
  }
  button('다음 문항', () => reset((index + 1) % policy.items.length));
  button('다시 연습', () => reset(), true);
}
const saved = async () =>
  (await historyList())
    .filter((a) => a.exam === exam && policy.items.some((q) => q.id === a.question))
    .sort((a, b) => b.created - a.created);
function open(item: Attempt) {
  index = policy.items.findIndex((q) => q.id === item.question);
  history.replaceState(null, '', '?exam=' + exam + '&id=' + item.id);
  if (item.result) show(item);
  else pending(item);
}
// One step to the next older saved answer, wrapping around.
async function others(item: Attempt) {
  const all = await saved();
  // The list arrives later; another answer may be open by then.
  if (all.length < 2 || state !== 'results' || shown !== item.id) return;
  const next = all[(all.findIndex((a) => a.id === item.id) + 1) % all.length];
  actions.prepend(button('다른 답변', () => open(next)));
}
window.addEventListener('beforeunload', (e) => {
  if (active) {
    e.preventDefault();
    e.returnValue = '';
  }
});
for (const event of ['workspaceleave', 'pagehide'])
  window.addEventListener(event, () => {
    player.pause();
    stopQuestion();
    release();
  });
async function init() {
  policy = (await (await fetch('/api/english')).json())[exam];
  el('exam').textContent = exam === 'opic' ? '오픽' : policy.label;
  el('drill').onclick = () => {
    timed = false;
    reset();
  };
  el('timed').onclick = () => {
    timed = true;
    reset();
  };
  policy.items.forEach((q, i) => {
    const b = document.createElement('button');
    b.textContent = q.title;
    b.onclick = () => reset(i);
    el('items').append(b);
  });
  const id = params.get('id');
  if (archive) {
    el('lead').textContent = '이전 방식으로 저장한 답변을 다시 듣고 피드백을 확인합니다.';
    el('console-title').textContent = '저장한 답변';
    const all = await saved();
    const item = id ? all.find((a) => a.id === id) : (all.find((a) => a.question === params.get('question')) ?? all[0]);
    if (item) return open(item);
    // Nothing was saved with the earlier drill: there is nothing to look at here.
    if (!id) return location.replace(workspace);
    transition('error', '이 계정에서 답변을 찾지 못했습니다.');
    el('prompt').textContent = '';
    button('오픽 연습으로', () => location.assign(workspace), true);
    return;
  }
  if (!id)
    return reset(
      Math.max(
        0,
        policy.items.findIndex((q) => q.id === params.get('question')),
      ),
    );
  const item = await load(id);
  if (!item || item.exam !== exam || !policy.items.some((q) => q.id === item.question)) {
    reset();
    notice.textContent = '이 계정에서 답변을 찾지 못했습니다.';
    return;
  }
  index = policy.items.findIndex((q) => q.id === item.question);
  if (item.result) show(item);
  else pending(item);
}
init().catch(() => {
  notice.textContent = '문항이나 기록을 불러오지 못했습니다.';
  button('다시 시도', () => location.reload());
});
