// The interview question above the recorder. One recording answers one question.
import { getCompletedSessions, interviewErased, onInterviewErased, type SessionMeta } from '../session-store';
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
  // New follow-ups point to their parent. Retries point to the recording
  // itself, which holds the exact question and focus asked at the time.
  const source = getCompletedSessions().find(
    s => s.attempt === params.get('follow') && s.sessionId === sessionId && s.question?.index === index,
  );
  const snapshot = source?.question?.follow;
  let follow = snapshot ?? (source?.answer?.review.follow_up
    ? { id: source.answer.review.follow_id, from: source.attempt!, base: source.question!.text }
    : undefined);
  const followText = snapshot ? source!.question!.text : source?.answer?.review.follow_up ?? '';
  const [back, forward] = card.querySelectorAll('button');
  document.getElementById('practice-root')!.classList.add('asking');
  card.hidden = false;
  let locked = false;
  let erased = false;
  function forget() {
    erased = true;
    follow = undefined;
    card.textContent = '다른 탭에서 면접 질문을 삭제했어요. 녹음은 질문 없이 저장돼요.';
    for (const key of ['q', 'follow', 'mock', 'minutes']) params.delete(key);
    history.replaceState(history.state, '', location.pathname + '?' + params);
  }
  onInterviewErased(id => { if (id === sessionId) forget(); });
  if (interviewErased(sessionId)) forget();

  function draw() {
    if (erased) return;
    const q = questions[index];
    document.getElementById('question-place')!.textContent =
      `질문 ${index + 1}/${questions.length}` + (follow ? ' · 꼬리 질문' : answered.has(index) ? ' · 답변함' : '');
    document.getElementById('question-text')!.textContent = follow ? followText : q.question;
    document.getElementById('question-source')!.textContent = follow ? '앞 질문 · ' + follow.base : sourceText(q);
    back.disabled = locked || index === 0;
    forward.disabled = locked || index === questions.length - 1;
    params.set('q', String(index));
    if (!follow) params.delete('follow');
    history.replaceState(history.state, '', location.pathname + '?' + params);
  }
  back.onclick = () => {
    index--;
    follow = undefined;
    draw();
  };
  forward.onclick = () => {
    index++;
    follow = undefined;
    draw();
  };
  draw();
  return {
    current: (): SessionMeta['question'] => erased ? undefined : ({
      index,
      total: questions.length,
      text: follow ? followText : questions[index].question,
      ...(follow && { follow }),
    }),
    lock(value: boolean) {
      if (value === locked) return;
      locked = value;
      draw();
    },
  };
}
