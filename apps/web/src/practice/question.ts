// The interview question above the recorder. One recording answers one question.
import { getCompletedSessions, type SessionMeta } from '../session-store';
import { sourceText, type Interview } from '../interview';

export function questionCard(interview: Interview | null | undefined, sessionId: string) {
  const questions = interview?.questions ?? [];
  if (!questions.length) return { current: () => undefined, lock: () => {} };
  const params = new URLSearchParams(location.search);
  const answered = new Set(
    getCompletedSessions()
      .filter((s) => s.sessionId === sessionId && s.question)
      .map((s) => s.question!.index),
  );
  const asked = params.has('q') ? Number(params.get('q')) : NaN;
  const next = questions.findIndex((_, i) => !answered.has(i));
  let index = Number.isInteger(asked) && questions[asked] ? asked : Math.max(0, next);

  const card = document.getElementById('question-card')!;
  const [back, forward] = card.querySelectorAll('button');
  document.getElementById('practice-root')!.classList.add('asking');
  card.hidden = false;
  let locked = false;

  function draw() {
    const q = questions[index];
    document.getElementById('question-place')!.textContent =
      `질문 ${index + 1}/${questions.length}` + (answered.has(index) ? ' · 답변함' : '');
    document.getElementById('question-text')!.textContent = q.question;
    document.getElementById('question-source')!.textContent = sourceText(q);
    back.disabled = locked || index === 0;
    forward.disabled = locked || index === questions.length - 1;
    params.set('q', String(index));
    history.replaceState(history.state, '', location.pathname + '?' + params);
  }
  back.onclick = () => {
    index--;
    draw();
  };
  forward.onclick = () => {
    index++;
    draw();
  };
  draw();
  return {
    current: (): SessionMeta['question'] => ({ index, total: questions.length, text: questions[index].question }),
    lock(value: boolean) {
      if (value === locked) return;
      locked = value;
      draw();
    },
  };
}
