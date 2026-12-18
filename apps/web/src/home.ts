import './theme';
import { getActiveUser, scoped } from './app-api';
import { bindGuestNavigation } from './guest-navigation';
import { lastPractice } from './preferences';

const goal = document.querySelector('#home-goal')!;
const exam = document.querySelector<HTMLElement>('#home-date')!;
const hint = document.querySelector('#home-hint')!;
const action = document.querySelector<HTMLAnchorElement>('#home-action')!;
const footer = document.querySelector<HTMLElement>('.workspace-actions')!;

if (getActiveUser()) {
  document.querySelector<HTMLElement>('.review-links')!.hidden = false;
  const recent = document.getElementById('recent-practice')!;
  // Guest visits must not open an account's local practice databases.
  void import('./recent-practice')
    .then(({ renderRecent }) => renderRecent(recent))
    .catch(() => { recent.textContent = '최근 기록을 불러오지 못했습니다.'; })
    .finally(() => recent.setAttribute('aria-busy', 'false'));
  document.querySelector<HTMLElement>('.goal-link')!.hidden = false;
  // Read only this account's preferences. Opening home never changes the last practice.
  const last = lastPractice();
  const link = [...document.querySelectorAll<HTMLAnchorElement>('.practice-links a')]
    .find(item => item.getAttribute('href') === last);
  if (link) {
    hint.textContent = '최근 연습';
    action.href = link.href;
    action.textContent = link.querySelector('strong')!.textContent + ' 열기';
    footer.hidden = false;
  }
  goal.textContent = localStorage.getItem(scoped('speakup-goal')) || '아직 설정한 목표가 없어요.';
  const date = localStorage.getItem(scoped('speakup-exam-date'));
  if (date) {
    exam.textContent = '시험일  ' + date.replaceAll('-', '. ');
    exam.hidden = false;
  }
} else {
  goal.textContent = '로그인하면 내 목표와 시험 일정을 확인할 수 있어요.';
  hint.textContent = '연습 기록을 저장하려면 로그인하세요.';
  footer.hidden = false;
  bindGuestNavigation();
}
