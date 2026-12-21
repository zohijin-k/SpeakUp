import { scoped } from './app-api';

export const routes = {
  general: 'create-project.html',
  toeic: 'toeic.html',
  opic: 'english.html?exam=opic',
};
// Saved by the profile form before this area was split. Kept so that saved goals still match.
export const coachingGoal = '자유 연습';
export const isExam = (goal: string) => goal === '토익스피킹' || goal === '오픽';
export type Practice = keyof typeof routes;
export function lastPractice() {
  const last = localStorage.getItem(scoped('speakup-last'));
  return last && Object.hasOwn(routes, last) ? routes[last as Practice] : '';
}
export function visit(section: Practice) {
  // Never persist a session URL, transcript, or an in-progress recording as the entry route.
  try {
    localStorage.setItem(scoped('speakup-last'), section);
  } catch { /* Practice is still available without a saved shortcut. */ }
}
