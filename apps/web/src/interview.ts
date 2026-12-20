import { getCompletedSessions, saveCompletedSession, setPendingAnalysis, unfinishedAnalyses } from './session-store';

export interface InterviewQuestion {
  question: string;
  source: string;
  basis: 'resume' | 'posting' | 'common';
}
export interface Interview {
  company: string;
  role: string;
  questions: InterviewQuestion[];
}

// Asked in almost every interview. The whole list is used without a résumé.
export function commonQuestions(company: string, role: string): InterviewQuestion[] {
  const place = [company, role].filter(Boolean).join(' ');
  return [
    '1분 동안 자기소개를 해 주세요.',
    place + ' 직무에 지원한 이유를 말씀해 주세요.',
    '본인의 강점과 보완하고 싶은 점을 하나씩 말씀해 주세요.',
    '어려운 문제를 해결했던 경험을 말씀해 주세요.',
    '다른 사람과 의견이 달랐을 때 어떻게 조율했나요?',
    '입사하면 가장 먼저 무엇을 배우고 싶나요?',
  ].map((question) => ({ question, source: '', basis: 'common' }));
}

async function answer<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body as T;
  throw Object.assign(new Error(typeof body.detail === 'string' ? body.detail : ''), { status: response.status });
}

export async function readResume(file: File) {
  const form = new FormData();
  form.append('file', file);
  return answer<{ text: string; pages: number; trimmed: boolean }>(
    await fetch('/api/interview/resume', { method: 'POST', body: form }),
  );
}

export async function writeQuestions(
  input: { company: string; role: string; posting: string; resume: string; round: number },
  signal: AbortSignal,
) {
  return answer<{ questions: InterviewQuestion[]; trimmed: boolean }>(
    await fetch('/api/interview/questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    }),
  );
}

export interface AnswerReview {
  status: 'checked' | 'short' | 'unrelated';
  items: { id: string; label: string; found: boolean; quote: string; tip: string }[];
  follow_up: string;
  follow_id: string;
  mismatch: string;
}

export async function reviewAnswer(input: Record<string, string>) {
  return answer<AnswerReview>(
    await fetch('/api/interview/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  );
}

export async function access(sessionId: string) {
  return answer<{ focus_goals: string[]; interview: Interview | null }>(
    await fetch('/api/sessions/' + encodeURIComponent(sessionId)),
  );
}

// The server forgets the company, the role and the questions. Recordings and reports in this
// browser stay, without the question text that came from the résumé.
export async function forgetInterview(sessionId: string) {
  await answer(await fetch('/api/sessions/' + encodeURIComponent(sessionId) + '/interview', { method: 'DELETE' }));
  for (const session of getCompletedSessions())
    if (session.sessionId === sessionId && session.question) {
      const { question, answer, ...rest } = session;
      saveCompletedSession(rest);
    }
  for (const { question, ...rest } of unfinishedAnalyses())
    if (rest.sessionId === sessionId && question) setPendingAnalysis(rest);
}

export const sourceText = (q: InterviewQuestion) =>
  q.source ? (q.basis === 'posting' ? '채용 공고 · ' : '이력서 · ') + q.source : '';
