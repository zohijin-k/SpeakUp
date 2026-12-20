import { formatClock } from './clock';
import { getCompletedSessions, type CompletedSession } from './session-store';

export interface MockAttempt {
  id: string;
  minutes: number;
  seconds: number;
  end: boolean;
}

function historyFor(sessionId: string, id: string, sessions = getCompletedSessions()) {
  return sessions
    .filter(row => row.sessionId === sessionId && row.mock?.id === id && row.question)
    .reverse();
}

const spent = (rows: CompletedSession[]) => rows.reduce((n, s) => n + s.mock!.seconds, 0);

// The recording budget excludes local inference and device setup. Derive the next
// question from saved answers so reload/back cannot reset the time or skip a question.
function nextTurn(rows: CompletedSession[]) {
  const last = rows.at(-1);
  if (!last) return { index: 0, follow: '' };
  const q = last.question!;
  const remaining = last.mock!.minutes * 60 - spent(rows);
  if (last.mock!.end || remaining < 1) return null;
  const follow = last.answer?.review.follow_up && !q.follow && remaining >= (q.total - q.index) * 15;
  if (follow && last.attempt) return { index: q.index, follow: last.attempt };
  return q.index + 1 < q.total ? { index: q.index + 1, follow: '' } : null;
}

export function resumeMockFor(sessionId: string, sessions = getCompletedSessions()) {
  const last = sessions.find(row => row.sessionId === sessionId && row.mock);
  return last ? continueMock(last, sessions) : '';
}

export function continueMock(row: CompletedSession, sessions?: CompletedSession[]) {
  if (!row.mock) return '';
  const rows = historyFor(row.sessionId, row.mock.id, sessions);
  if (!nextTurn(rows)) return '';
  return 'practice.html?' + new URLSearchParams({
    type: 'interview', project: 'AI 면접', sessionId: row.sessionId, mock: row.mock.id,
    minutes: String(row.mock.minutes), input: rows.at(-1)?.mode ?? 'voice',
  });
}

export function prepareMock(params: URLSearchParams, sessionId: string, total: number) {
  const id = params.get('mock');
  const minutes = Number(params.get('minutes'));
  if (!id || !total || ![10, 20, 30].includes(minutes)) return;
  const rows = historyFor(sessionId, id);
  const turn = nextTurn(rows);
  if (!turn) {
    location.replace('report.html?session=' + encodeURIComponent(rows.at(-1)!.attempt!));
    throw new Error('이미 끝난 모의면접입니다.');
  }
  params.set('q', String(turn.index));
  if (turn.follow) params.set('follow', turn.follow);
  else params.delete('follow');
  const duration = rows[0]?.mock?.minutes ?? minutes;
  const remaining = duration * 60 - spent(rows);
  const slots = total - turn.index;
  // Leave time for a follow-up, then redistribute unused time over the remaining turns.
  const limit = Math.max(1, Math.floor(remaining / (turn.follow ? slots * 2 - 1 : slots * 1.5)));
  document.body.classList.add('mock-interview');
  document.getElementById('page-title')!.textContent = '실전 모의면접 · ' + duration + '분';
  document.getElementById('session-context')!.textContent = '코칭은 면접이 끝난 뒤 확인해요.';
  document.querySelector('.console h2')!.textContent = '실전 모의면접';
  document.querySelector('.dial small')!.textContent = '남은 답변 시간';
  const finish = document.querySelector<HTMLInputElement>('#mock-end')!;
  const clock = document.getElementById('mock-left')!;
  function update(elapsed: number) {
    clock.textContent = '전체 남은 시간 ' + formatClock(Math.max(0, Math.ceil(remaining - elapsed)));
    return formatClock(Math.max(0, Math.ceil(limit - elapsed)));
  }
  update(0);
  return {
    limit, update, mode: rows.at(-1)?.mode,
    snapshot: (seconds: number): MockAttempt => ({
      id, minutes: duration, seconds: Math.min(limit, Math.ceil(seconds)), end: finish.checked,
    }),
  };
}

export function mockSummary(session: CompletedSession) {
  if (!session.mock) return;
  const rows = historyFor(session.sessionId, session.mock.id);
  const next = continueMock(session);
  const box = document.createElement('section');
  box.className = 'mock-summary';
  const heading = document.createElement('h3');
  heading.textContent = next ? '모의면접 진행 중' : '실전 모의면접 종합 리포트';
  const summary = document.createElement('p');
  const main = rows.filter(row => !row.question!.follow).length;
  summary.textContent = '답변 ' + main + '/' + session.question!.total + '개 · 꼬리 질문 ' +
    (rows.length - main) + '개 · 녹음 ' + formatClock(spent(rows)) + ' / ' + session.mock.minutes + '분';
  box.append(heading, summary);
  const gaps = new Map<string, number>();
  for (const row of rows) {
    for (const item of row.answer?.review.items ?? []) {
      if (!item.found) gaps.set(item.label, (gaps.get(item.label) ?? 0) + 1);
    }
  }
  const priority = [...gaps].sort((a, b) => b[1] - a[1])[0];
  if (priority) {
    const advice = document.createElement('p');
    advice.textContent = '먼저 보완할 점 · ' + priority[0] + ' (' + priority[1] + '개 답변에서 미확인)';
    box.append(advice);
  }
  if (next) {
    const link = document.createElement('a');
    link.className = 'btn btn-primary';
    link.href = next;
    link.textContent = '모의면접 이어서 하기';
    box.append(link);
  }
  const list = document.createElement('ol');
  for (const row of rows) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = 'report.html?session=' + encodeURIComponent(row.attempt!);
    const q = row.question!;
    const review = row.answer?.review;
    const missing = review?.items.filter(i => !i.found).map(i => i.label);
    const reason = !review ? '분석 다시 시도' : review.status === 'short' ? '짧은 답변' :
      review.status === 'unrelated' ? '질문과의 연결 확인' : review.mismatch ? '수치 확인' :
      missing?.length ? missing.join(' · ') + ' 보완' : '근거 확인';
    link.textContent = (q.follow ? '↳ 꼬리 질문' : '질문 ' + (q.index + 1)) + ' · ' + q.text;
    const hint = document.createElement('small');
    hint.textContent = formatClock(row.mock!.seconds) + ' · ' + reason;
    item.append(link, hint);
    if (reason !== '근거 확인') {
      const retry = document.createElement('a');
      retry.className = 'link';
      retry.href = 'practice.html?' + new URLSearchParams({
        sessionId: row.sessionId, type: 'interview', project: 'AI 면접', q: String(q.index),
        ...(q.follow && { follow: row.attempt ?? q.follow.from }),
      });
      retry.textContent = '다시 답하기';
      item.append(retry);
    }
    list.append(item);
  }
  box.append(list);
  return box;
}
