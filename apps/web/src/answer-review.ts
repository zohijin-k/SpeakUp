// What the learner said, next to what an interviewer listens for. No score: each item shows the
// sentence it was found in, or a suggestion when none was found.
import { access, reviewAnswer, type AnswerReview } from './interview';
import { saveCompletedSession, type CompletedSession } from './session-store';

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
      project: session.project,
      type: session.type,
      goal: session.goal.join(','),
      q: String(session.question!.index),
      follow: session.attempt ?? session.sessionId,
    })
  );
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

  function show(review: AnswerReview) {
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
    body.replaceChildren(...parts);
  }

  async function check() {
    body.replaceChildren(el('p', '답변 내용을 확인하고 있어요.'));
    again.disabled = true;
    const answer = text.value.trim();
    try {
      // Erased interview details are simply left out.
      const { interview } = await access(session.sessionId).catch(() => ({ interview: null }));
      const asked = interview?.questions[question!.index];
      const { follow } = question!;
      const review = answer
        ? await reviewAnswer({
            question: follow ? `${follow.base} ${question!.text}`.slice(0, 300) : question!.text,
            role: interview?.role ?? '',
            company: interview?.company ?? '',
            source: asked?.basis === 'resume' ? asked.source : '',
            basis: asked?.basis ?? 'common',
            focus: follow?.id ?? '',
            answer: answer.slice(0, 6000),
          })
        : ({ status: 'short', items: [], follow_up: '', follow_id: '', mismatch: '' } satisfies AnswerReview);
      session.answer = { text: answer, review };
      saveCompletedSession(session);
      show(review);
    } catch {
      body.replaceChildren(el('p', '답변 내용을 확인하지 못했어요. 녹음과 전달력 리포트는 그대로 있어요.'));
    } finally {
      again.disabled = false;
    }
  }
  again.onclick = () => void check();
  if (session.answer) show(session.answer.review);
  else void check();
}
