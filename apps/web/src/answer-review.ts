// What the learner said, next to what an interviewer listens for. No score: each item shows the
// sentence it was found in, or a suggestion when none was found.
import { access, reviewAnswer, type AnswerReview } from './interview';
import { kindOf } from './coaching-kinds';
import { transcriptPrefix } from './app-api';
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

const LIMIT = 6000;

// A free talk or a presentation has no question. Its topic is only a title, so nothing is compared with it.
async function checkStory(session: CompletedSession, text: string): Promise<AnswerReview> {
  if (!text) return { status: 'short', items: [], follow_up: '', follow_id: '', mismatch: '' };
  // The opening states the topic and the ending sums it up. Keep both of a very long talk.
  const half = LIMIT / 2 - 1;
  const sent = text.length > LIMIT ? text.slice(0, half) + ' ' + text.slice(-half) : text;
  const review = await reviewAnswer({ kind: kindOf(session.type), text: sent }, 'story');
  return sent === text ? review : { ...review, mismatch: '이야기가 길어서 앞부분과 끝부분만 확인했어요.' };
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
  // An interview without its question was erased, or comes from an older version.
  const story = !question && kindOf(session.type) !== 'interview';
  if (!question && !story) return;
  card.hidden = false;
  if (story) {
    card.querySelector('h2')!.textContent = kindOf(session.type) === 'free' ? '이야기 내용' : '발표 내용';
    card.querySelector('textarea')!.setAttribute('aria-label', '받아쓴 이야기');
  }
  const body = card.querySelector<HTMLElement>('.answer-body')!;
  const text = card.querySelector('textarea')!;
  const again = card.querySelector<HTMLButtonElement>('#answer-again')!;
  const attempt = session.attempt ?? session.sessionId;
  const key = transcriptPrefix(session.sessionId) + encodeURIComponent(attempt);
  const editor = card.querySelector('details')!;
  const auto = (session.report.subtitle_segments ?? []).map(s => s.text.trim()).join(' ').trim();
  let sequence = 0;
  let unsafe = false;
  text.value = spokenText(session);
  try {
    const draft = sessionStorage.getItem(key);
    if (draft !== null) text.value = draft;
  } catch { /* The unload warning protects edits if storage is unavailable. */ }
  window.addEventListener('beforeunload', event => {
    if (!unsafe || interviewErased(session.sessionId)) return;
    event.preventDefault();
    event.returnValue = true;
  });

  const original = el('p', '', 'original-text');
  again.before(original);
  function show(review: AnswerReview, saved = true) {
    original.textContent = auto && auto !== text.value.trim() ? '자동 전사 · ' + auto : '';
    original.hidden = !original.textContent;
    const parts: HTMLElement[] = [];
    if (story && !text.value.trim()) parts.push(el('p', '받아쓴 글이 없어요. 녹음을 들어 보고 아래에 직접 적으면 확인할 수 있어요.'));
    else if (review.status === 'short' && story) parts.push(el('p', '말한 내용이 짧아 확인하지 못했어요. 두세 문장으로 이어서 말해 보세요.'));
    else if (review.status === 'short') parts.push(el('p', '답변이 짧아 내용을 확인하지 못했어요. 두세 문장으로 다시 말해 보세요.'));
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
      if (story && review.items.some(item => !item.found))
        parts.push(el('p', '말했는데 찾지 못했다면 받아쓴 글을 확인해 주세요. 표현에 따라 놓칠 수도 있어요.', 'note'));
    }
    if (review.mismatch) parts.push(el('p', review.mismatch, 'mismatch'));
    if (saved && review.follow_up) {
      const next = el('div', '', 'follow');
      const link = el('a', story ? '다시 말하기' : '꼬리 질문에 답하기', 'btn btn-ghost');
      link.href = story ? document.querySelector<HTMLAnchorElement>('#retry-link')!.href : followUpLink(session);
      next.append(el('small', story ? '다음에는 이 질문의 답도 넣어 보세요' : '이어질 수 있는 질문'), el('strong', review.follow_up), link);
      parts.push(next);
    }
    const compare = saved && !story && comparison(session, review);
    if (compare) parts.push(compare);
    const summary = saved && mockSummary(session);
    if (summary) parts.unshift(summary);
    body.replaceChildren(...parts);
  }

  function syncDraft() {
    const changed = text.value.trim() !== spokenText(session).trim();
    again.textContent = changed ? story ? '고친 내용으로 다시 확인' : '수정한 답변 분석하기' : '다시 확인';
    try {
      if (changed) sessionStorage.setItem(key, text.value);
      else sessionStorage.removeItem(key);
      unsafe = false;
    } catch { unsafe = changed; }
    return changed;
  }

  function edited() {
    sequence++;
    again.disabled = false;
    original.hidden = true;
    if (syncDraft()) {
      editor.open = true;
      body.replaceChildren(el('p', unsafe
        ? '임시 저장이 안 돼요. 이 화면을 떠나기 전에 수정한 답변을 분석해 주세요.'
        : '수정한 내용은 아직 분석하지 않았어요. 이 탭에 임시 저장했어요.'));
    } else if (session.answer) show(session.answer.review);
    else body.replaceChildren(el('p', '원래 전사로 돌아왔어요. 다시 확인을 눌러 주세요.'));
  }

  async function check() {
    const request = ++sequence;
    body.replaceChildren(el('p', story ? '이야기 내용을 확인하고 있어요.' : '답변 내용을 확인하고 있어요.'));
    again.disabled = true;
    const answer = text.value.trim();
    try {
      const review = await (story ? checkStory : checkAnswer)(session, answer);
      if (request !== sequence || answer !== text.value.trim() || interviewErased(session.sessionId)) return;
      const latest = getCompletedSessions().find(r => r.sessionId === session.sessionId && (r.attempt ?? r.sessionId) === attempt);
      if (!latest || latest.question?.text !== question?.text) {
        body.replaceChildren(el('p', '이전 연습을 찾지 못했어요. 학습 기록에서 다시 확인해 주세요.'));
        return;
      }
      if (latest.answer?.text !== session.answer?.text && latest.answer?.text !== answer) {
        body.replaceChildren(el('p', '다른 탭에서 답변이 바뀌었어요. 새로고침한 뒤 수정 내용을 확인해 주세요.'));
        return;
      }
      latest.answer = { text: answer, review };
      try {
        saveCompletedSession(latest);
      } catch {
        show(review, false);
        body.prepend(el('p', '분석 결과를 저장하지 못했어요. 브라우저 저장 공간을 확보한 뒤 다시 확인해 주세요.', 'mismatch'));
        return;
      }
      session.answer = latest.answer;
      syncDraft();
      show(review);
    } catch {
      if (request !== sequence) return;
      if (interviewErased(session.sessionId)) {
        location.reload();
        return;
      }
      body.replaceChildren(el('p', (story ? '이야기' : '답변') + ' 내용을 확인하지 못했어요. 녹음과 전달력 리포트는 그대로 있어요.'));
      const summary = answer === spokenText(session).trim() && mockSummary(session);
      if (summary) body.prepend(summary);
      editor.open = true;
      again.textContent = story ? '다시 시도' : '답변 분석 다시 시도';
    } finally {
      if (request === sequence) again.disabled = false;
    }
  }
  again.onclick = () => void check();
  text.oninput = edited;
  if (text.value.trim() !== spokenText(session).trim()) edited();
  else if (session.answer) show(session.answer.review);
  else void check();
}
