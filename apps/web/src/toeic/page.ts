import { guidance, recurring } from '../review-guidance';
import { playable } from '../playback';
import { chips, listen as replayRegions, marked, regions, wordTable } from '../transcript';
import { visit } from '../preferences';
import { getActiveUser, scoped } from '../app-api';
import { monitor, updateDial } from '../practice/dial';
import { review } from '../english-review';
import { asset, Session, type Stage } from './engine';
import {
  graded,
  labels,
  audio,
  list,
  annotate,
  type Question,
  type Take,
  type Run,
  type Kind,
} from './store';
import { feedback, growth, summary, practiceCondition } from './progress';

const byId = (id: string) => document.getElementById(id)!;
const outline = byId('navigator'),
  head = byId('head'),
  surface = byId('surface'),
  data = byId('data'),
  controls = byId('controls'),
  msg = byId('message');
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
}
function button(label: string, click: () => void, primary = false) {
  const b = el('button', label, primary ? 'btn btn-primary' : 'btn');
  b.onclick = click;
  return b;
}
function tabs(names: string[], current: number, open: (i: number) => void) {
  const group = el('div', '', 'switches');
  names.forEach((name, i) => {
    const b = button(name, () => open(i));
    b.setAttribute('aria-pressed', String(i === current));
    group.append(b);
  });
  return group;
}
function select(name: string, names: string[], idx: number, choose: (i: number) => void) {
  const box = el('select');
  box.setAttribute('aria-label', name);
  names.forEach((n) => box.add(new Option(n)));
  box.selectedIndex = idx;
  box.onchange = () => choose(box.selectedIndex);
  return box;
}
const kinds = Object.keys(labels) as Kind[];
let bank: Question[] = [],
  runs: Run[] = [],
  q: Question,
  number = 1,
  timed = true;
const question = (id: string) => bank.find((x) => x.id === id)!;
const pool = () => bank.filter((x) => x.kind === q.kind);
const all = () => runs.flatMap((r) => r.takes);
const title = (item: Question) => item.set + '회 · ' + item.number + '번';
const preview = new Audio();
let urls: string[] = [];
let refresh: ((id: string) => void) | undefined;
// Uncertain words in a transcript replay their part of the answer in the panel's own player.
replayRegions(surface, () => surface.querySelector<HTMLAudioElement>('.replay audio'));
const stamp = new Intl.DateTimeFormat('ko-KR', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
function reset(view: string) {
  refresh = undefined;
  delete document.body.dataset.lesson;
  document.body.dataset.state = view;
  document.body.classList.toggle('reviewing', view === 'result' || view === 'confirm');
  byId('state').textContent = '대기 중';
  updateDial(0, 0, '준비 시간');
  preview.pause();
  surface.querySelectorAll('audio').forEach((a) => a.pause());
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  outline.hidden = true;
  outline.replaceChildren();
  head.replaceChildren();
  controls.replaceChildren();
  msg.textContent = '';
  data.replaceChildren();
  data.scrollTop = 0;
  data.className = '';
  surface.replaceChildren(data);
}
function listen(src: string) {
  preview.src = asset(src);
  preview.play().catch((error) => {
    // A second click replaces the first request. That is not a failure.
    if (error?.name !== 'AbortError') msg.textContent = '음원을 재생할 수 없습니다.';
  });
}
function material(item: Question, stage?: Stage, mock = false) {
  data.replaceChildren();
  data.className = 'material';
  if (stage === 'direction') {
    data.append(el('h1', labels[item.kind]), el('p', '안내를 들으세요.'));
    return;
  }
  if (item.image) {
    const img = el('img');
    img.src = asset(item.image);
    img.alt = '묘사할 사진';
    data.classList.add('photo');
    data.append(el('p', item.prompt), img);
    return;
  }
  if (item.sheet) {
    const { title, date, venue, rows } = item.sheet;
    const table = el('table');
    for (const [time, event] of rows) {
      const row = table.insertRow();
      row.append(el('th', time), el('td', event));
    }
    data.append(el('h1', title), el('p', date + ' · ' + venue), table);
    if (mock || stage === 'preview' || stage === 'intro') return;
  }
  if (item.context && !item.sheet) data.append(el('p', item.context, 'muted'));
  if (stage !== 'intro') data.append(el('p', item.prompt, 'prompt'));
}
// The overview never changes the order of a running exam.
function questionMap(item: Question, locked = false) {
  const strip = el('div', '', 'strip');
  strip.setAttribute('aria-label', '문항 진행');
  const recorded = new Set(all().map((t) => t.question));
  for (const entry of bank.filter((x) => x.set === item.set)) {
    const pick = button(String(entry.number), () => {
      q = entry;
      menu();
    });
    pick.setAttribute('aria-label', title(entry) + (recorded.has(entry.id) ? ' 녹음 있음' : ''));
    pick.classList.toggle('has-recording', recorded.has(entry.id));
    pick.setAttribute('aria-pressed', String(item.id === entry.id));
    pick.disabled = locked;
    strip.append(pick);
  }
  surface.querySelector('.strip')?.remove();
  data.before(strip);
}

function recent(run: Run, index: number) {
  outline.hidden = false;
  outline.append(el('h2', '최근 답변'));
  const date = stamp;
  let remaining = 6;
  for (const other of runs) {
    for (const [i, t] of other.takes.entries()) {
      const item = question(t.question);
      const b = button('', () => show(other, i));
      b.className = 'recent-answer';
      b.setAttribute('aria-pressed', String(other === run && index === i));
      b.append(
        el('strong', labels[item.kind] + ' · ' + title(item)),
        el('small', date.format(other.created)),
      );
      outline.append(b);
      if (--remaining === 0) return;
    }
  }
}
const guide = byId('exam-guide') as HTMLDialogElement;
const guideKey = scoped('toeic-format-v1');
function examGuide() {
  if (guide.open) return;
  guide.showModal();
  guide.querySelector('.guide-content')!.scrollTop = 0;
  try {
    localStorage.setItem(guideKey, 'seen');
  } catch {
    // Practice still works if browser preferences are unavailable.
  }
}

function menu(mode = 0, filter = 0) {
  reset('setup');
  document.body.dataset.lesson = ['drill', 'mock', 'history'][mode];
  if (mode !== 2) visit('toeic');
  else document.body.classList.add('reviewing');
  const search = new URLSearchParams({ question: q.id, timed: String(timed) });
  history.replaceState(null, '', mode === 2 ? '#history' : mode === 1 ? '?mock=' + number : '?' + search);
  head.append(tabs(['집중 연습', '모의고사', '기록·복습'], mode, (i) => menu(i)));
  if (mode !== 2) {
    const info = button('시험 안내', examGuide);
    info.className = 'guide-open';
    info.setAttribute('aria-haspopup', 'dialog');
    head.append(info);
  }
  const bar = el('div', '', 'options');
  if (mode === 2) {
    outline.hidden = !runs.length;
    outline.append(el('h2', '기록 분류'), bar);
  } else {
    surface.prepend(bar);
  }
  if (mode === 0) {
    questionMap(q);
    bar.append(
      select(
        '연습 세트',
        [1, 2, 3, 4, 5].map((n) => '모의 세트 ' + n),
        q.set - 1,
        (i) => {
          q = bank.find((x) => x.set === i + 1 && x.number === q.number)!;
          menu();
        },
      ),
    );
    const group = pool();
    bar.append(
      select('유형', Object.values(labels), kinds.indexOf(q.kind), (i) => {
        q = bank.find((x) => x.kind === kinds[i] && x.set === q.set)!;
        menu();
      }),
      select('문항', group.map(title), group.indexOf(q), (i) => {
        q = group[i];
        menu();
      }),
    );
    const toggle = el('label'),
      box = el('input');
    box.type = 'checkbox';
    box.checked = timed;
    box.onchange = () => {
      timed = box.checked;
      menu();
    };
    toggle.append(box, '시간 제한');
    const bottom = el('div', '', 'row question-tools');
    // After the last question the same control returns to the first one, and says so.
    const next = button(q.number === 11 ? '1번 문항으로 →' : '다음 문항 →', () => {
      q = bank.find((x) => x.set === q.set && x.number === (q.number % 11) + 1)!;
      menu();
    });
    bottom.append(toggle, next);
    surface.append(bottom);
    updateDial(timed ? q.prepare : 0, 0, timed ? '준비 시간' : '답변 시간');
    material(q);
    if (!q.image && !q.sheet) {
      const intro = el('h1', '', 'task-heading');
      const cue =
        q.kind === 'read'
          ? '지문을 소리 내어 읽으세요.'
          : q.kind === 'opinion'
            ? '의견과 그 이유를 말하세요.'
            : '질문에 답하세요.';
      intro.append(el('span', 'Q' + q.number), cue);
      data.prepend(intro);
    }
    msg.textContent = timed
      ? (q.sheet ? '자료 45초 · ' : '') + '준비 ' + q.prepare + '초 · 답변 ' + q.seconds + '초'
      : '바로 녹음 · 최대 10분';
    if (q.audio) controls.append(button('질문 듣기', () => listen(q.audio!)));
    controls.append(button(timed ? '연습 시작' : '녹음 시작', () => start([q], false), true));
  } else if (mode === 1) {
    bar.append(
      select(
        '모의고사 회차',
        [1, 2, 3, 4, 5].map((n) => '실전 모의고사 ' + n + '회'),
        number - 1,
        (i) => {
          number = i + 1;
          menu(1);
        },
      ),
    );
    const items = bank.filter((x) => x.set === number);
    byId('state').textContent = '실전 모의고사';
    const brief = el('div', '', 'brief');
    brief.append(
      el('h2', '응시 전 확인'),
      el('p', '실제 시험은 약 20분입니다. 이 모의고사는 약 12분이며 분석 시간은 별도예요.'),
      el('p', '준비 시간이 끝나면 자동으로 녹음하고 다음 문항으로 넘어갑니다.'),
      el('p', '모든 답변을 마친 뒤 결과를 확인할 수 있어요.'),
    );
    data.append(brief);
    data.prepend(el('h1', '모의고사 11문항 · 약 12분'));
    const table = el('table');
    table.className = 'timing';
    const names = table.createTHead().insertRow();
    for (const name of ['문항', '유형', '준비 시간', '답변 시간']) {
      const cell = el('th', name);
      cell.scope = 'col';
      names.append(cell);
    }
    const body = table.createTBody();
    const each = (values: number[]) =>
      new Set(values).size > 1
        ? values.join(' · ') + '초'
        : (values.length > 1 ? '각 ' : '') + values[0] + '초';
    for (const kind of kinds) {
      const group = items.filter((item) => item.kind === kind);
      const row = body.insertRow();
      const reading = group.find((x) => x.preview)?.preview;
      const first = el('th', group.map((x) => x.number).join(' · '));
      first.scope = 'row';
      row.append(
        first,
        el('td', labels[kind]),
        el('td', (reading ? '자료 읽기 ' + reading + '초 + ' : '') + each(group.map((x) => x.prepare))),
        el('td', each(group.map((x) => x.seconds))),
      );
    }
    data.insertBefore(table, brief);
    data.append(
      el(
        'p',
        '안내와 질문을 듣고 녹음 표시가 켜지면 답하세요. 8~10번은 자료만 표시됩니다. 화면을 벗어나거나 새로고침하면 응시가 중단됩니다.',
      ),
    );
    msg.textContent = '이 브라우저에 문항별로 저장합니다.';
    controls.append(button('응시 시작', () => start(items, true), true));
  } else {
    bar.append(tabs(['전체 기록', '복습 필요', '성장 분석'], filter, (i) => menu(2, i)));
    if (filter === 2) growth(data, runs, question);
    else
      for (const run of runs) {
        const prefix =
          run.mode === 'mock'
            ? '모의고사 ' + question(run.questions[0]).set + '회'
            : '집중 연습 ' + title(question(run.questions[0]));
        const entry = (text: string, i: number) => {
          const b = button('', () => show(run, i));
          b.classList.add('entry');
          b.append(el('strong', text), el('span', new Date(run.created).toLocaleString('ko-KR'), 'muted'));
          data.append(b);
        };
        if (!filter)
          entry(
            prefix +
              ' · ' +
              (run.complete ? '완료' : '중단') +
              ' ' +
              run.takes.length +
              '/' +
              run.questions.length,
            0,
          );
        else
          run.takes.forEach((t, i) => {
            const task = t.confirmed?.task ?? t.result?.task;
            if (!task?.coverage || task.grammar.length)
              entry(
                title(question(t.question)) +
                  ' · ' +
                  labels[question(t.question).kind] +
                  ' · ' +
                  (!task
                    ? jobs.has(run.id)
                      ? '분석 중'
                      : '미분석'
                    : task.grammar.length
                      ? '문법'
                      : task.coverage === null && !t.confirmed
                        ? '말하기 연습'
                        : '내용 확인'),
                i,
              );
          });
      }
    if (!data.childElementCount) data.append(el('p', '표시할 기록이 없습니다.'));
    msg.textContent = '현재 브라우저 · 내 계정';
    refresh = () => {
      const scroll = data.scrollTop;
      menu(2, filter);
      data.scrollTop = scroll;
    };
    controls.append(button('집중 연습', () => menu(), true));
  }
}
const stages = {
  direction: '안내',
  intro: '상황',
  preview: '자료 확인',
  listen: '질문',
  prepare: '준비',
  answer: '녹음 중',
  saving: '저장 중',
};
async function start(items: Question[], mock: boolean) {
  reset('loading');
  document.body.dataset.lesson = mock ? 'exam' : 'practice';
  msg.textContent = '자료와 마이크를 준비하고 있습니다.';
  if (!mock) questionMap(items[0], true);
  const name = el('strong', title(items[0])),
    status = el('span');
  head.append(name, status);
  status.setAttribute('role', 'status');
  let last = '',
    duration = 0,
    wasEarly = false;
  const session = new Session(items, mock, timed, (item, stage, seconds, play) => {
    if (last !== item.id + stage + play) {
      questionMap(item, true);
      duration = stage === 'answer' && !mock && !timed ? 600 : seconds;
    }
    updateDial(seconds, duration, stages[stage]);
    if (last === item.id + stage + play) return;
    last = item.id + stage + play;
    document.body.dataset.state = stage;
    name.textContent = title(item) + ' / 11';
    byId('state').textContent = stages[stage];
    status.textContent = stages[stage] + (play ? ' ' + play + '/' + item.plays : '');
    msg.textContent =
      labels[item.kind] + ' · ' + (mock || timed ? '답변 ' + item.seconds + '초' : '최대 10분');
    if (!mock) stop.textContent = stage === 'answer' ? '녹음 종료' : '중단';
    stop.disabled = stage === 'saving';
    stop.classList.toggle('btn-primary', !mock && stage === 'answer');
    const early = !mock && (stage === 'preview' || stage === 'prepare');
    // Leave the old target empty after the countdown. Under load a pointer
    // event can arrive even after the double-click guard has expired.
    skip.hidden = !early && !wasEarly;
    skip.style.visibility = early ? '' : 'hidden';
    skip.disabled = !early;
    if (early) skip.textContent = stage === 'preview' ? '자료 확인 완료' : '준비 완료';
    const moved = wasEarly;
    wasEarly = early;
    if (moved) {
      // Also guard against repeated keyboard activation as focus moves.
      const step = last;
      skip.disabled = stop.disabled = true;
      setTimeout(() => {
        if (last !== step) return;
        skip.disabled = !early;
        stop.disabled = stage === 'saving';
        if (document.activeElement === document.body) (early ? skip : stop).focus();
      }, 600);
    }
    if (stage !== 'saving') material(item, stage, mock);
  });
  const skip = button('준비 완료', () => session.next(), true);
  skip.hidden = true;
  const stop = button(mock ? '응시 중단' : '중단', () => {
    stop.disabled = true;
    session.stop();
  });
  controls.append(stop, skip);
  const run = await session.execute(monitor);
  runs.unshift(run);
  if (run.complete) evaluate(run);
  show(run, 0);
}
// Serialize local inference while letting the learner move to another take.
// Only the currently mounted result panel may react to a completion.
const jobs = new Map<string, AbortController>();
const failures = new Map<string, number>();
window.addEventListener('workspaceleave', () => {
  refresh = undefined;
  jobs.forEach((job) => job.abort());
});
let queue = Promise.resolve();
let running: string | undefined;
function evaluate(run: Run) {
  if (jobs.has(run.id)) return;
  const job = new AbortController();
  jobs.set(run.id, job);
  failures.delete(run.id);
  refresh?.(run.id);
  queue = queue.then(async () => {
    try {
      job.signal.throwIfAborted();
      running = run.id;
      refresh?.(run.id);
      for (const take of run.takes) {
        if (take.result) continue;
        job.signal.throwIfAborted();
        try {
          const form = new FormData();
          form.set('question', take.question);
          form.set('owner', getActiveUser()!.id);
          form.set('audio', await audio(take.id), 'answer.webm');
          const res = await fetch('/api/english', {
            method: 'POST',
            body: form,
            // An untimed answer can last ten minutes and a local model may be slower than speech.
            signal: AbortSignal.any([job.signal, AbortSignal.timeout(120000 + take.elapsed * 3)]),
          });
          if (!res.ok) throw Error();
          const result = graded.parse(await res.json());
          await annotate(run, take, { result });
        } catch {
          // One answer that cannot be analysed must not hold back the others.
          // The saved clip remains available for an explicit retry.
          job.signal.throwIfAborted();
          failures.set(run.id, (failures.get(run.id) || 0) + 1);
        }
        refresh?.(run.id);
      }
    } catch {
      // Put off by the learner.
    } finally {
      running = undefined;
      if (jobs.get(run.id) === job) {
        jobs.delete(run.id);
        refresh?.(run.id);
      }
    }
  });
}
async function player(take: Take, container: HTMLElement) {
  const a = el('audio');
  a.controls = true;
  a.preload = 'metadata';
  a.setAttribute('aria-label', '내 답변 듣기');
  a.onplay = () =>
    surface.querySelectorAll('audio').forEach((other) => {
      if (other !== a) other.pause();
    });
  container.append(a);
  try {
    const blob = await audio(take.id);
    if (!blob) throw Error();
    const sound = await playable(blob);
    if (!a.isConnected) return;
    a.src = URL.createObjectURL(sound);
    urls.push(a.src);
  } catch {
    a.replaceWith(el('p', '저장된 녹음을 열지 못했습니다.'));
  }
}
function confirmTranscript(run: Run, index: number, from = 1) {
  const take = run.takes[index];
  reset('confirm');
  head.append(el('strong', title(q) + ' · 전사 확인'));
  data.className = 'confirm';
  data.append(el('p', '녹음을 듣고 실제로 말한 내용만 입력하세요. 자동 전사는 그대로 보관합니다.'));
  const marks = take.confirmed ? [] : regions(take.result!);
  if (marks.length) {
    const cues = el('p', '', 'hint');
    cues.innerHTML = '먼저 들어 볼 곳 ' + chips(marks);
    data.append(cues);
  } else if (!take.confirmed && guidance(take.result!)) data.append(el('p', guidance(take.result!), 'hint'));
  const replay = el('div', '', 'replay');
  data.append(replay);
  void player(take, replay);
  const input = el('textarea');
  input.setAttribute('aria-label', '확인한 전사');
  input.lang = 'en';
  input.maxLength = 6000;
  input.value = take.confirmed?.text ?? take.result!.text;
  data.append(input);
  const cancel = button('취소', () => show(run, index, from));
  const submit = button(
    '확인 후 분석',
    async () => {
      const text = input.value.trim();
      if (!/[a-z]/i.test(text) || text.length > 6000) {
        msg.textContent = '영어 답변을 6,000자 이내로 입력하세요.';
        return;
      }
      submit.disabled = cancel.disabled = input.disabled = true;
      const form = new FormData();
      form.set('question', take.question);
      form.set('text', text);
      form.set('owner', getActiveUser()!.id);
      try {
        const res = await fetch('/api/toeic/review', {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw Error();
        const task = graded.shape.task.parse(await res.json());
        await annotate(run, take, { confirmed: { text, task } });
        show(run, index);
      } catch {
        msg.textContent = '저장하지 못했습니다. 연결 상태와 저장 공간을 확인하세요.';
        submit.disabled = cancel.disabled = input.disabled = false;
      }
    },
    true,
  );
  controls.append(cancel, submit);
}
function show(run: Run, index: number, tab = 0) {
  reset('result');
  if (run.takes.length)
    history.replaceState(null, '', '#' + new URLSearchParams({ run: run.id, take: String(index) }));
  const take = run.takes[index];
  head.append(
    button('기록', () => menu(2)),
    el('strong', run.complete ? '답변 완료' : '연습 중단'),
  );
  if (take)
    head.append(
      select(
        '답변',
        run.takes.map((t) => title(question(t.question))),
        index,
        (i) => show(run, i),
      ),
    );
  if (!run.complete) data.append(el('p', run.reason));
  if (!take) {
    controls.append(button('돌아가기', () => menu(run.mode === 'mock' ? 1 : 0), true));
    return;
  }
  q = question(take.question);
  recent(run, index);
  surface.prepend(tabs(['피드백', '전사', '측정', '비교', '문제'], tab, (i) => show(run, index, i)));
  // Takes of this question under the same condition, newest first. Other conditions are not compared.
  const peers = runs
    .filter((r) => practiceCondition(r) === practiceCondition(run))
    .flatMap((r) => r.takes.map((t) => ({ t, created: r.created })))
    .filter((x) => x.t.question === take.question);
  if (tab === 4) {
    material(q);
    if (!q.image && !q.sheet) {
      const intro = el('h1', '', 'task-heading');
      const cue =
        q.kind === 'read'
          ? '지문을 소리 내어 읽으세요.'
          : q.kind === 'opinion'
            ? '의견과 그 이유를 말하세요.'
            : '질문에 답하세요.';
      intro.append(el('span', 'Q' + q.number), cue);
      data.prepend(intro);
    }
    if (q.audio) surface.append(button('질문 듣기', () => listen(q.audio!)));
  } else if (tab === 3) {
    data.className = 'compare';
    data.append(el('h2', practiceCondition(run) + ' · 같은 문항 답변 ' + peers.length + '개'));
    const answer = (name: string, x: (typeof peers)[number]) => {
      const part = el('section');
      part.append(
        el('h3', name + (x.t === take ? ' · 지금 보는 답변' : '')),
        el('small', stamp.format(x.created)),
      );
      void player(x.t, part);
      const text = el('p', x.t.confirmed?.text ?? (x.t.result?.text || '전사 없음'), 'spoken');
      text.lang = 'en';
      part.append(
        text,
        el(
          'small',
          (x.t.confirmed ? '확인한 전사 · ' : x.t.result ? '자동 전사 · ' : '') +
            summary(x.t) +
            (x.t.confirmed ? ' · 자동 분석 기준' : ''),
        ),
      );
      return part;
    };
    const pair = el('div', '', 'pair');
    pair.append(answer('첫 시도', peers.at(-1)!));
    if (peers.length > 1) pair.append(answer('최근 시도', peers[0]));
    else {
      const next = el('section', '', 'vacant');
      next.append(el('h3', '최근 시도'), el('p', '한 번 더 답하면 최근 시도와 비교할 수 있습니다.'));
      pair.append(next);
    }
    data.append(pair);
    const first = peers.at(-1)!.t.confirmed,
      last = peers[0].t.confirmed;
    if (peers.length > 1 && first && last && first.task.grammar.length)
      data.append(el('p', recurring(first.task.grammar, last.task.grammar), 'change'));
    else if (peers.length > 1)
      data.append(
        el(
          'p',
          first && last
            ? '첫 시도에서 확인한 문법 교정 후보가 없어 반복 여부를 세지 않았습니다.'
            : '두 답변의 전사를 모두 확인하면 같은 교정 후보가 반복됐는지 볼 수 있습니다.',
          'change',
        ),
      );
    if (peers.length > 2) {
      const between = el('details');
      between.append(el('summary', '그 사이 답변 ' + (peers.length - 2) + '개'));
      for (const x of peers.slice(1, -1).reverse()) between.append(answer('', x));
      data.append(between);
    }
    const others = runs.filter((r) => practiceCondition(r) !== practiceCondition(run));
    for (const condition of new Set(others.map(practiceCondition))) {
      const other = others
        .filter((r) => practiceCondition(r) === condition)
        .flatMap((r) => r.takes)
        .find((t) => t.question === take.question);
      if (!other) continue;
      const apart = el('details');
      // With no second take to compare under this condition, the other recording is the one to hear.
      apart.open = peers.length < 2;
      apart.append(
        el('summary', condition + ' · 별도 녹음'),
        el('p', '진행 조건이 달라 비교에서 제외했습니다.'),
      );
      void player(other, apart);
      apart.append(el('p', other.result?.text || '전사 없음'));
      data.append(apart);
    }
  } else {
    const replay = el('div', '', 'replay');
    data.before(replay);
    void player(take, replay);
  }
  const retry = button('분석 계속', () => evaluate(run));
  const defer = button('나중에 분석', () => {
    jobs.get(run.id)?.abort();
    jobs.delete(run.id);
    refresh?.(run.id);
  });
  let rendered = false;
  const waiting = !take.result;
  refresh = (id) => {
    if (id !== run.id) return;
    // The comparison was drawn before this answer had its measurements.
    if (tab === 3 && waiting && take.result) return show(run, index, 3);
    const pending = run.takes.filter((t) => !t.result).length;
    const active = jobs.has(id);
    retry.remove();
    defer.remove();
    if (pending) controls.prepend(active ? defer : retry);
    if (pending && active && running !== id) msg.textContent = '저장 완료 · 분석 대기 중';
    else if (pending && active)
      msg.textContent =
        '저장 완료 · 전사 및 분석 중 ' + (run.takes.length - pending + 1) + '/' + run.takes.length;
    else if (pending && failures.has(id))
      msg.textContent = '답변 ' + failures.get(id) + '개를 분석하지 못했습니다. 녹음은 저장되어 있습니다.';
    else msg.textContent = labels[q.kind] + ' · 녹음 ' + (take.elapsed / 1000).toFixed(1) + '초';
    if (tab > 2 || rendered) return;
    if (run.complete) data.replaceChildren();
    if (!take.result) {
      if (run.complete)
        data.append(
          el('h2', active ? '내 답변을 다시 들어보세요' : '녹음이 저장되어 있습니다'),
          el(
            'p',
            active
              ? '녹음을 들으며 기다리거나 다른 문제를 풀어 보세요. 결과는 기록에 저장됩니다.'
              : '분석이 완료되지 않았습니다. 로컬 서버 연결을 확인하고 분석을 이어가세요.',
          ),
        );
      return;
    }
    rendered = true;
    if (tab === 0) {
      feedback(data, take.result, q, take.confirmed, {
        confirm: () => confirmTranscript(run, index, 0),
        compare: peers.length > 1 ? () => show(run, index, 3) : undefined,
        attempts: peers.length,
      });
    } else if (tab === 1) {
      // The automatic transcript is always kept. A confirmed one is shown next to it, never instead of it.
      const marks = regions(take.result);
      const flow = el('div', '', 'review-flow');
      if (take.confirmed) {
        const mine = el('section', '', 'said');
        const text = el('p', take.confirmed.text, 'spoken');
        text.lang = 'en';
        mine.append(el('h2', '확인한 전사'), el('small', '피드백 분석에 사용'), text);
        flow.append(mine);
      }
      const auto = el('section', '', 'said');
      auto.innerHTML =
        '<h2>자동 전사 <small>' +
        (take.confirmed ? '원본 보존' : marks.length ? '확인할 곳 ' + marks.length : '확인 표시 없음') +
        '</small></h2><p class="spoken" lang="en">' +
        (take.result.text ? marked(take.result) : '인식된 발화가 없습니다.') +
        '</p>' +
        (marks.length
          ? '<p class="hint">밑줄 친 단어를 누르면 그 부분의 녹음을 들을 수 있어요. 인식이 불확실하다는 표시이며 오류라는 뜻은 아닙니다.</p>'
          : '');
      auto.append(button('전사 확인·수정', () => confirmTranscript(run, index)));
      flow.append(auto);
      const detail = el('details');
      detail.append(el('summary', '단어별 시각과 인식 확률'));
      detail.insertAdjacentHTML('beforeend', wordTable(take.result));
      data.append(flow, detail);
    } else {
      review(take.result, 'signals');
    }
  };
  refresh(run.id);
  controls.append(
    button(run.mode === 'drill' ? '다시 연습' : '이 문항 연습', () => {
      timed = run.timed;
      if (run.mode === 'drill') void start([q], false);
      else menu();
    }),
  );
  if (run.takes.length > 1) {
    controls.append(
      button(
        index + 1 === run.takes.length ? '첫 답변으로' : '다음 답변',
        () => show(run, (index + 1) % run.takes.length),
        true,
      ),
    );
  } else {
    controls.append(
      button(
        '다음 문제',
        () => {
          const group = pool();
          q = group[(group.indexOf(q) + 1) % group.length];
          menu();
        },
        true,
      ),
    );
  }
}
try {
  const response = await fetch('/api/toeic');
  if (!response.ok) throw Error();
  bank = await response.json();
  runs = await list();
  const fromHome = !location.search && !location.hash;
  const params = new URLSearchParams(location.search);
  q = bank.find((x) => x.id === params.get('question')) || bank[0];
  timed = params.get('timed') !== 'false';
  number = [1, 2, 3, 4, 5].find((n) => String(n) === params.get('mock')) ?? 1;
  // The fragment identifies a review in the current user's local history only.
  const reviewId = new URLSearchParams(location.hash.slice(1)).get('run');
  const saved = reviewId && runs.find((run) => run.id === reviewId);
  const index = Number(new URLSearchParams(location.hash.slice(1)).get('take'));
  if (saved && saved.takes.length) show(saved, saved.takes[index] ? index : 0);
  else menu(reviewId || location.hash === '#history' ? 2 : params.has('mock') ? 1 : 0);
  // Never interrupt a recording, a review link, or an explicit question selection.
  if (fromHome) {
    try {
      if (!localStorage.getItem(guideKey)) examGuide();
    } catch {
      // The guide remains available from the header.
    }
  }
} catch {
  data.textContent = '문제 또는 기록을 열 수 없습니다. 브라우저 저장 권한과 서버 연결을 확인하세요.';
  controls.append(button('다시 연결', () => location.reload()));
}
