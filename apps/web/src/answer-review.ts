// What the learner said, next to what an interviewer listens for. No score: each item shows the
// sentence it was found in, or a suggestion when none was found.
import { access, reviewAnswer, type AnswerReview } from './interview';
import { mockSummary } from './mock-interview';
import { findPreviousSession } from './report-utils';
import { extractSessionMetrics } from './growth-metrics';
import { clearInterviewRecords, interviewErased, getCompletedSessions, saveCompletedSession, type CompletedSession } from './session-store';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', name = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (name) node.className = name;
  return node;
};
export const spokenText = (session: CompletedSession) =>
  session.answer?.text ?? (session.report.subtitle_segments ?? []).map((s) => s.text.trim()).join(' ').trim();

export function followUpLink(session: CompletedSession) {
  return (
    'practice.html?' +
    new URLSearchParams({
      sessionId: session.sessionId,
      project: 'AI 면접',
      type: session.type,
      goal: session.goal.join(','),
      q: String(session.question!.index),
      follow: session.attempt ?? session.sessionId,
    })
  );
}

export async function checkAnswer(session: CompletedSession, answer: string): Promise<AnswerReview> {
  const question = session.question;
  // Never fall back to sending a stale question if this session was erased or
  // the owner check failed. A deletion can also arrive while access is pending.
  if (!question || interviewErased(session.sessionId)) throw new Error('삭제된 면접입니다.');
  const { interview } = await access(session.sessionId);
  if (interview === null) {
    clearInterviewRecords(session.sessionId, session.project);
    throw new Error('삭제된 면접입니다.');
  }
  const asked = interview?.questions[question.index];
  if (!asked || interviewErased(session.sessionId)) throw new Error('질문을 확인할 수 없습니다.');
  const { follow } = question;
  return answer
    ? await reviewAnswer({
        question: follow ? follow.base.slice(0, 140) + ' ' + question.text.slice(0, 159) : question.text,
        role: interview?.role ?? '',
        company: interview?.company ?? '',
        source: asked?.basis === 'resume' ? asked.source : '',
        basis: asked?.basis ?? 'common',
        focus: follow?.id ?? '',
        answer: answer.slice(0, 6000),
      })
    : ({ status: 'short', items: [], follow_up: '', follow_id: '', mismatch: '' } satisfies AnswerReview);
}

function comparison(session: CompletedSession, review: AnswerReview) {
  const previous = findPreviousSession(getCompletedSessions(), session);
  if (!previous) return;
  const box = el('section', '', 'answer-comparison');
  box.append(el('strong', '같은 질문에 다시 답했어요'));
  const takes = el('div', '', 'takes');
  for (const [label, row] of [['이전 답변', previous], ['이번 답변', session]] as const) {
    const part = el('div');
    const rate = extractSessionMetrics(row).fillersPerMin;
    part.append(el('small', label + (rate == null ? '' : ' · 필러 ' + rate.toFixed(1) + '회/분')),
      el('p', spokenText(row) || '전사 없음'));
    takes.append(part);
  }
  box.append(takes);
  for (const item of review.items) {
    const before = previous.answer?.review.items.find(old => old.id === item.id);
    if (!before) continue;
    const state = (found: boolean) => found ? '확인' : '미확인';
    box.append(el('p', item.label + ' · ' + state(before.found) + ' → ' + state(item.found)));
    if (!before.found && item.found) box.append(el('q', item.quote));
  }
  const link = el('a', '이전 녹음과 리포트 열기');
  link.href = 'report.html?session=' + encodeURIComponent(previous.attempt ?? previous.sessionId);
  box.append(link);
  return box;
}

export function answerCard(session: CompletedSession) {
  const card = document.getElementById('answer-card')!;
  const question = session.question;
  if (!question) return;
  card.hidden = false;
  const body = card.querySelector<HTMLElement>('.answer-body')!;
  const text = card.querySelector('textarea')!;
  const again = card.querySelector<HTMLButtonElement>('#answer-again')!;
  text.value = spokenText(session);

  const original = el('p', '', 'original-text');
  again.before(original);
  function show(review: AnswerReview) {
    const auto = (session.report.subtitle_segments ?? []).map(s => s.text.trim()).join(' ').trim();
    original.textContent = auto && auto !== text.value.trim() ? '자동 전사 · ' + auto : '';
    original.hidden = !original.textContent;
    const parts: HTMLElement[] = [];
    if (review.status === 'short') parts.push(el('p', '답변이 짧아 내용을 확인하지 못했어요. 두세 문장으로 다시 말해 보세요.'));
    if (review.status === 'unrelated')
      parts.push(el('p', '질문과 이어지는 내용을 찾지 못했어요. 첫 문장에서 질문에 바로 답해 보세요.'));
    if (review.items.length) {
      const list = el('ul');
      for (const item of review.items) {
        const row = el('li', '', item.found ? 'found' : '');
        row.append(el('strong', item.label), el('span', item.found ? '찾았어요' : '찾지 못했어요'));
        row.append(item.found ? el('q', item.quote) : el('p', item.tip));
        list.append(row);
      }
      parts.push(list);
    }
    if (review.mismatch) parts.push(el('p', review.mismatch, 'mismatch'));
    if (review.follow_up) {
      const next = el('div', '', 'follow');
      const link = el('a', '꼬리 질문에 답하기', 'btn btn-ghost');
      link.href = followUpLink(session);
      next.append(el('small', '이어질 수 있는 질문'), el('strong', review.follow_up), link);
      parts.push(next);
    }
    const compare = comparison(session, review);
    if (compare) parts.push(compare);
    const summary = mockSummary(session);
    if (summary) parts.unshift(summary);
    body.replaceChildren(...parts);
  }

  async function check() {
    body.replaceChildren(el('p', '답변 내용을 확인하고 있어요.'));
    again.disabled = true;
    const answer = text.value.trim();
    try {
      const review = await checkAnswer(session, answer);
      if (!getCompletedSessions().some(r => (r.attempt ?? r.sessionId) === (session.attempt ?? session.sessionId) && r.question)) return;
      session.answer = { text: answer, review };
      saveCompletedSession(session);
      show(review);
    } catch {
      if (interviewErased(session.sessionId)) {
        location.reload();
        return;
      }
      body.replaceChildren(el('p', '답변 내용을 확인하지 못했어요. 녹음과 전달력 리포트는 그대로 있어요.'));
      const summary = mockSummary(session);
      if (summary) body.prepend(summary);
    } finally {
      again.disabled = false;
    }
  }
  again.onclick = () => void check();
  if (session.answer) show(session.answer.review);
  else void check();
}
