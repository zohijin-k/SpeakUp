import { getActiveUser, scoped } from './app-api';
import { bindGuestNavigation } from './guest-navigation';
import { lastPractice, routes, type Practice } from './preferences';

const el = (id: string) => document.getElementById(id)!;
const user = getActiveUser();
const guide = document.querySelector('dialog')!;
const purposes = guide.querySelectorAll<HTMLButtonElement>('[data-purpose]');
const descriptions = {
  general: '카메라, 아바타, 음성 중에서 골라요. 아바타는 카메라로 움직임을 읽고 고양이와 음성만 저장해요.',
  toeic: '집중 연습에서는 문항과 시간 제한을 고를 수 있어요. 모의고사는 11문항을 순서대로 진행해요.',
  opic: '주제를 고르고 내 경험을 이야기하세요. 자유 연습에서 답변 틀을 열어 말할 순서를 정할 수 있어요.',
};
let choice: Practice = 'general';
let step = 0;
function draw() {
  el('tour-title').textContent = ['무엇을 연습할까요?', '어떻게 연습할까요?', '말하고, 다시 들어보세요.'][
    step
  ];
  el('tour-copy').textContent = [
    '목적을 선택하면 알맞은 연습을 안내해 드려요.',
    descriptions[choice],
    '시작 전에 장치 사용을 허용해 주세요. 저장한 답변과 분석은 이 브라우저의 학습 기록에서 확인할 수 있어요.',
  ][step];
  el('purpose').hidden = step !== 0;
  (el('back') as HTMLButtonElement).disabled = step === 0;
  el('progress').textContent = step + 1 + ' / 3';
  el('next').textContent = step === 2 ? '학습 시작' : '다음';
  for (const b of purposes) b.setAttribute('aria-pressed', String(b.dataset.purpose === choice));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    el('step').animate(
      [
        { opacity: 0.4, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 180 },
    );
}
for (const b of purposes)
  b.onclick = () => {
    choice = b.dataset.purpose as Practice;
    draw();
  };
el('next').onclick = () => {
  if (step === 2) {
    const target = document.querySelector<HTMLAnchorElement>(
      '.site-nav nav a[href="' + routes[choice] + '"]',
    )!;
    guide.close();
    target.click();
  } else {
    step++;
    draw();
  }
};
el('back').onclick = () => {
  step--;
  draw();
};
el('skip').onclick = () => guide.close();
guide.onclose = () => history.replaceState(null, '', location.pathname);
function tour() {
  if (location.hash === '#guide') {
    step = 0;
    draw();
    guide.showModal();
  } else guide.close();
}
window.onhashchange = tour;
document.querySelector<HTMLAnchorElement>('.help')!.href = '#guide';
bindGuestNavigation();
tour();

if (!user) {
  document.querySelector<HTMLElement>('.welcome')!.hidden = false;
} else {
  document.querySelector<HTMLElement>('.home-grid')!.hidden = false;
  const read = (key: string) => localStorage.getItem(scoped('speakup-' + key)) || '';
  const exam = read('exam'),
    grade = read('grade'),
    date = read('exam-date');
  el('greeting').textContent = user.display_name + '님' + (exam ? ' · ' + exam : '');
  el('home-goal').textContent = grade ? '목표 ' + grade : exam || read('goal') || '목표를 설정해 보세요.';
  el('target').textContent = [grade && exam, (grade || exam) && read('goal'), date]
    .filter(Boolean)
    .join(' · ');
  if (date) {
    const today = new Date();
    const days =
      (Date.parse(date) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000;
    el('home-date').textContent = days === 0 ? 'D-Day' : days > 0 ? 'D-' + days : 'D+' + -days;
  }
  const action = el('home-action') as HTMLAnchorElement;
  action.href =
    lastPractice() || (exam === '토익스피킹' ? routes.toeic : exam === '오픽' ? routes.opic : routes.general);
  const { records, rowLabel } = await import('./recent-practice');
  const { rows, partial } = await records();
  const latest = rows[0];
  if (latest) {
    el('next-label').textContent = '이어서 연습';
    el('category').textContent = latest.category;
    el('topic').textContent = latest.title;
    el('description').textContent = '지난 답변을 떠올리며 같은 주제로 한 번 더 말해 보세요.';
    action.href = latest.retry;
    action.querySelector('span')!.textContent = '이어서 연습하기';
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
    day.append(label, check);
    el('days').append(day);
    monday.setDate(monday.getDate() + 1);
  }
  el('day-count').textContent = count ? count + '일 학습' : '연습 기록 없음';
  const recent = el('recent-practice');
  recent.replaceChildren();
  for (const row of rows
    .slice()
    .sort((a, b) => Number(b.review) - Number(a.review))
    .slice(0, 3)) {
    const link = document.createElement('a');
    link.href = row.href;
    link.append(...rowLabel(row));
    recent.append(link);
  }
  if (partial) recent.append('일부 기록을 불러오지 못했습니다.');
  else if (!rows.length) recent.textContent = '연습을 마치면 여기에서 답변을 다시 들을 수 있어요.';
  recent.setAttribute('aria-busy', 'false');
}
