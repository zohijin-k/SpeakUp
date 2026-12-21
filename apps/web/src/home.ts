import { getActiveUser, scoped } from './app-api';
import { kindOf } from './coaching-kinds';
import { bindGuestNavigation } from './guest-navigation';
import { coachingGoal, isExam, lastPractice, routes, type Practice } from './preferences';

const el = (id: string) => document.getElementById(id)!;
const user = getActiveUser();
const guide = document.querySelector('dialog')!;
const purposes = guide.querySelectorAll<HTMLButtonElement>('[data-purpose]');
const content = document.querySelector<HTMLElement>('.guide')!;
const inputs = content.querySelectorAll<HTMLButtonElement>('[data-input]');
const descriptions = {
  general: '아바타는 카메라로 움직임만 읽어요. 실제 장치는 연습 화면에서 직접 켭니다.',
  toeic: '마이크로 답해요. 집중 연습은 한 문항씩, 모의고사는 11문항을 이어서 녹음해요.',
  opic: '질문을 듣고 내 경험을 이야기해요. 마이크만 사용하고 답변이 끝나면 직접 종료해요.',
};
const samples = {
  free: {
    lead: '주말에 ', before: '그냥 좀 쉬었어요.', after: '동네 공원을 걷고 카페에서 책을 읽었어요.',
    tip: '무엇을 했는지 구체적으로 말해 보세요.',
  },
  interview: {
    lead: '저는 ', before: '팀원들과 잘 협력했습니다.', after: '팀원들의 의견을 모아 업무 순서를 정했습니다.',
    tip: '팀에서 직접 맡은 일을 말해 보세요.',
  },
  presentation: {
    lead: '오늘은 ', before: '설문에 대해 발표하겠습니다.', after: '설문에서 가장 많이 나온 불편 두 가지를 소개하겠습니다.',
    tip: '청중이 듣게 될 핵심 내용을 먼저 알려 주세요.',
  },
  toeic: {
    lead: 'The woman ', before: 'is working.', after: 'is typing on a laptop at her desk.',
    tip: '사진 속 행동과 장소를 함께 묘사해 보세요.',
  },
  opic: {
    lead: 'Last weekend, I ', before: 'go to the park.', after: 'went to the park.',
    tip: '지난 주말에 한 일을 과거형으로 말해 보세요.',
  },
};
let mode = 'voice';
let choice: Practice = 'general';
let kind: string | undefined = 'interview';
let step = 0;
function showSample() {
  const sample = samples[choice === 'general' ? kindOf(kind) : choice];
  el('sample-tip').textContent = sample.tip;
  for (const part of ['before', 'after'] as const) {
    const line = el('sample-' + part);
    line.lang = choice === 'general' ? 'ko' : 'en';
    const phrase = document.createElement(part === 'after' ? 'ins' : choice === 'opic' ? 'del' : 'span');
    phrase.textContent = sample[part];
    line.replaceChildren(sample.lead, phrase);
  }
}
function draw() {
  el('tour-title').textContent = [
    '무엇을 연습할까요?',
    choice === 'general' ? '어떻게 연습할까요?' : '음성으로 답해요',
    '답변을 다듬고 다시 말해요',
  ][step];
  el('tour-copy').textContent = [
    '나에게 맞는 연습 방법을 찾아보세요.',
    descriptions[choice],
    '학습 기록에서 녹음과 분석을 확인하고 같은 주제로 다시 연습할 수 있어요.',
  ][step];
  el('inputs').hidden = step !== 1;
  el('sample').hidden = step !== 2;
  if (step === 2) showSample();
  for (const b of inputs) {
    b.hidden = choice !== 'general' && b.dataset.input !== 'voice';
    b.setAttribute('aria-pressed', String(b.dataset.input === (choice === 'general' ? mode : 'voice')));
  }
  el('purpose').hidden = step !== 0;
  (el('back') as HTMLButtonElement).disabled = step === 0;
  el('progress').textContent = '시작 가이드　' + (step + 1) + ' / 3';
  el('next').textContent = step === 2 ? '학습 시작' : step === 1 ? '복습 예시 보기' : '연습 방법 보기';
  for (const b of purposes) b.setAttribute('aria-pressed', String(b.dataset.purpose === choice && b.dataset.kind === kind));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    el('step').animate(
      [
        { opacity: 0.4, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 180 },
    );
}
for (const b of inputs)
  b.onclick = () => {
    mode = b.dataset.input!;
    draw();
  };
for (const b of purposes)
  b.onclick = () => {
    choice = b.dataset.purpose as Practice;
    kind = b.dataset.kind;
    draw();
  };
el('next').onclick = () => {
  if (step === 2) {
    if (choice === 'general') {
      location.assign(routes.general + '?type=' + kind + '&input=' + mode);
    } else {
      document.querySelector<HTMLAnchorElement>('.site-nav nav a[href="' + routes[choice] + '"]')!.click();
    }
  } else {
    step++;
    draw();
  }
};
el('back').onclick = () => {
  step--;
  draw();
};
function inline() {
  if (!user) {
    // The guide already sits on the guest home, so the header does not offer it a second time.
    document.querySelector<HTMLElement>('.home a[href="#guide"]')!.hidden = true;
    el('inline-guide').append(content);
    step = 0;
    draw();
  }
}
el('skip').onclick = () => {
  if (guide.open) guide.close();
  else location.assign('create-project.html?return=home');
};
guide.onclose = () => {
  history.replaceState(null, '', location.pathname);
  inline();
};
function tour() {
  if (location.hash === '#guide') {
    guide.append(content);
    step = 0;
    draw();
    guide.showModal();
  } else guide.close();
}
window.onhashchange = tour;
document.querySelector<HTMLAnchorElement>('.help')!.href = '#guide';
bindGuestNavigation();
inline();
tour();

if (!user) {
  document.querySelector<HTMLElement>('.welcome')!.hidden = false;
} else {
  document.querySelector<HTMLElement>('.home-grid')!.hidden = false;
  const read = (key: string) => localStorage.getItem(scoped('speakup-' + key)) || '';
  const goal = read('goal');
  const exam = read('exam'),
    grade = isExam(exam) ? read('grade') : '',
    date = read('exam-date');
  el('greeting').textContent =
    user.display_name +
    '님 · ' +
    new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
  el('home-goal').textContent = grade
    ? '목표 ' + grade
    : (exam === coachingGoal ? '면접·발표' : exam) || (goal ? '나의 학습 목표' : '목표를 설정해 보세요.');
  const goalLink = document.querySelector<HTMLAnchorElement>('.plan a')!;
  if (goal || exam || grade || date) goalLink.textContent = '목표 편집';
  el('target').textContent = [grade && (exam === coachingGoal ? '면접·발표' : exam), date, goal.length > 24 ? '목표 자세히 보기' : goal]
    .filter(Boolean)
    .join(' · ');
  if (goal.length > 24) {
    const link = document.createElement('a');
    link.href = 'profile.html';
    link.textContent = el('target').textContent;
    el('target').replaceChildren(link);
  }
  if (date) {
    const today = new Date();
    const days =
      (Date.parse(date) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000;
    el('home-date').textContent = days === 0 ? 'D-Day' : days > 0 ? 'D-' + days : 'D+' + -days;
  }
  const action = el('home-action') as HTMLAnchorElement;
  const preferred = exam === '토익스피킹' ? routes.toeic : exam === '오픽' ? routes.opic :
    exam === coachingGoal ? action.href : lastPractice();
  if (preferred && preferred !== routes.general) action.href = preferred;
  if (action.href.endsWith(routes.toeic) || action.href.endsWith(routes.opic)) {
    const toeic = action.href.endsWith(routes.toeic);
    el('topic').textContent = toeic ? '토익스피킹 · 지문 읽기' : '오픽 · 주제별 연습';
    el('description').textContent = toeic
      ? '45초 동안 준비한 다음 지문을 소리 내어 읽어 보세요.'
      : '관심 주제를 선택하고 질문에 담긴 상황을 내 경험과 연결해 보세요.';
  } else action.querySelector('span')!.textContent = 'AI 면접 시작';
  const { onInterviewErased } = await import('./session-store');
  onInterviewErased(() => location.reload());
  const { records, rowLabel } = await import('./recent-practice');
  const { rows, partial } = await records();
  const latest = rows[0];
  if (latest) {
    el('next-label').textContent = '이어서 연습';
    el('category').textContent = latest.category;
    el('topic').textContent = latest.title.length > 26 ? latest.category + ' 이어서 연습' : latest.title;
    if (latest.picture) {
      const picture = document.createElement('img');
      picture.src = '/toeic/' + latest.picture;
      picture.alt = '지난 사진 묘사 문항';
      picture.onerror = () => picture.remove();
      document.querySelector('.focus')!.append(picture);
    }
    el('description').textContent =
      (latest.cue && latest.cue.length <= 40 && latest.cue) ||
      (latest.review
        ? '지난 답변에서 고칠 부분을 확인하고 한 번 더 말해 보세요.'
        : '같은 주제로 다시 말하고 이전 답변과 비교해 보세요.');
    (el('previous') as HTMLAnchorElement).href = latest.href;
    el('previous').hidden = false;
    const resume = latest.mockSessionId && (await import('./mock-interview')).resumeMockFor(latest.mockSessionId);
    action.href = resume || latest.retry;
    action.querySelector('span')!.textContent = resume ? '모의면접 이어서 하기' : '이어서 연습하기';
    if (resume) {
      el('topic').textContent = '실전 모의면접';
      el('description').textContent = '남은 시간과 다음 질문을 불러와요.';
    }
  }
  const opic = await import('./opic/store');
  const active = (await opic.list().catch(() => [])).find(r => r.mock && !r.end);
  if (active && (!latest || active.created > latest.created)) {
    el('category').textContent = '오픽';
    const { remaining } = await import('./opic/clock');
    const open = remaining(active.created) > 0;
    el('topic').textContent = open ? '모의고사 이어서 열기' : '시간이 끝난 모의고사 확인';
    el('description').textContent =
      active.answers.length + '문항 저장 · ' +
      (open ? '중단 중에도 시험 시간이 흐릅니다.' : '저장한 답변을 복습할 수 있습니다.');
    action.href = opic.reviewUrl(active,0);
    action.querySelector('span')!.textContent = open ? '이어서 연습하기' : '답변 확인하기';
  }
  const days = new Set(rows.map((r) => new Date(r.created).toDateString()));
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  let count = 0;
  for (const label of '월화수목금토일') {
    const done = days.has(monday.toDateString());
    if (done) count++;
    const day = document.createElement('span');
    const check = document.createElement('b');
    if (done) check.textContent = '✓';
    if (monday.toDateString() === new Date().toDateString()) day.setAttribute('aria-current', 'date');
    day.setAttribute('aria-label', label + '요일 ' + (done ? '연습함' : '기록 없음'));
    day.append(label, check);
    el('days').append(day);
    monday.setDate(monday.getDate() + 1);
  }
  el('day-count').textContent = count ? count + '일 학습' : '연습 기록 없음';
  const recent = el('recent-practice');
  const queue = rows.filter((r) => r.review);
  const badge = document.createElement('span');
  badge.className = 'count';
  badge.textContent = String(queue.length);
  el('queue').replaceChildren(document.createTextNode('복습 필요 '), badge);
  function activity(review: boolean) {
    el('queue').setAttribute('aria-pressed', String(review));
    el('recent').setAttribute('aria-pressed', String(!review));
    recent.replaceChildren();
    for (const row of (review ? queue : rows).slice(0, 3)) {
      const link = document.createElement('a');
      link.href = row.href;
      const detail = document.createElement('span');
      detail.textContent = row.review ? '복습하기' : '다시 듣기';
      link.append(...rowLabel(row), detail);
      recent.append(link);
    }
    if (partial) recent.append('일부 기록을 불러오지 못했습니다.');
    else if (!recent.childElementCount)
      recent.textContent = review
        ? '현재 복습이 필요한 답변이 없어요.'
        : '연습을 마치면 여기에서 답변을 다시 들을 수 있어요.';
  }
  el('queue').onclick = () => activity(true);
  el('recent').onclick = () => activity(false);
  activity(false);
  recent.setAttribute('aria-busy', 'false');
}
