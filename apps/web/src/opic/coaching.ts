import type { Answer } from './store';
import type { Picked } from './plan';

// Optional fragments, not claims about what the speaker said or should say.
const bridges: Record<string, string[]> = {
  intro: ['One thing about me is …', 'I got interested in … when …'],
  describe: ['What stands out is …', 'Right next to …, there is …'],
  routine: ['On most …, I …', 'Whenever …, I usually …'],
  past: ['At the time, I …', 'After that, I …'],
  event: ['Just as …, something unexpected happened.', 'Looking back, …'],
  compare: ['Both … and …', 'While …, the other …'],
  ask: ['Could you tell me …?', 'And what about …?'],
  role: ['I’m calling about …', 'Would it be possible to …?'],
  solve: ['The issue is …', 'If that doesn’t work, could we …?'],
  opinion: ['What matters most to me is …', 'One reason is …'],
};
export function practiceCue(q: Picked, a: Answer) {
  const t = a.confirmed?.task ?? a.result?.task;
  const needing = q.expected_communicative_tasks.filter((k) => !t?.evidence[k]);
  const focus = needing[0] ?? q.expected_communicative_tasks[1];
  const cue = t?.evidence[q.expected_communicative_tasks[0]];
  const phrase = bridges[q.question_type]?.[q.expected_communicative_tasks.indexOf(focus)];
  let action = '같은 내용을 다른 말로 전해 보세요.';
  if (needing.length) action = '녹음에 이 내용이 있는지 먼저 확인하고, 필요할 때만 보충하세요.';
  if (a.skipped || t?.silent) action = '먼저 한 문장으로 답해 보세요.';
  return { cue, focus, phrase, action };
}
export function comparison(a: Answer, b: Answer) {
  const first = a.confirmed?.task,
    second = b.confirmed?.task;
  if (!first || !second) return '두 전사를 확인하면 문법 후보와 인용된 과제 수를 함께 비교할 수 있어요.';
  const shared = first.grammar.filter((x) => second.grammar.some((y) => y.reason === x.reason));
  return (
    '확인 전사 기준 · 문법 수정 후보 ' +
    first.grammar.length +
    ' → ' +
    second.grammar.length +
    '개 · 근거가 연결된 과제 ' +
    Object.keys(first.evidence).length +
    ' → ' +
    Object.keys(second.evidence).length +
    '개' +
    (shared.length ? ' · 두 답변에서 다시 확인할 부분 — ' + shared[0].reason : '')
  );
}
