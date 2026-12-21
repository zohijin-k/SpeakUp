import { historyList, type Result } from './drills';
import { readHistory, sessionMedia, type CompletedSession } from './session-store';
import { audio, labels, list, type Question } from './toeic/store';
import { getDisplayAxisScores, scoreGroup, questionKey } from './report-utils';
import { extractSessionMetrics } from './growth-metrics';
import { practiceCondition } from './toeic/progress';
import { modes } from './practice/mode';
import { kindOf, kinds } from './coaching-kinds';

export interface Entry {
  created: number;
  seconds?: number;
  category: string;
  coaching?: boolean;
  title: string;
  group: string;
  // Names the group where the context alone does not tell groups apart.
  kind?: string;
  context: string;
  cue?: string;
  picture?: string;
  subject: string;
  checks: string[];
  href: string;
  retry: string;
  mockSessionId?: string;
  text: string;
  suggestion?: string;
  media: () => Promise<Blob | undefined>;
  speed?: number | null;
  filler?: number | null;
  silence?: number | null;
  score?: number;
  verbal?: number | null;
  prosody?: number | null;
  nonverbal?: number | null;
  gaze?: number | null;
  review: boolean;
}

function measures(result?: Result) {
  if (!result) return {};
  const { seconds, quiet } = result.metrics;
  return {
    seconds,
    speed: result.wpm,
    filler: result.fillers && seconds > 0 ? (result.fillers.length * 60) / seconds : null,
    silence: seconds > 0 ? (100 * quiet.reduce((sum, [a, b]) => sum + b - a, 0)) / seconds : null,
  };
}

async function general(sessions: CompletedSession[]): Promise<Entry[]> {
  return sessions.map((s) => {
    const mode = s.mode ? modes[s.mode].label : s.source === 'upload' ? '업로드' : '이전 기록';
    const params = new URLSearchParams({ project: s.question ? 'AI 면접' : s.project, type: s.type, goal: s.goal.join(',') });
    if (s.sessionId && s.source === 'live') params.set('sessionId', s.sessionId);
    if (!s.question && s.situation) params.set('situation', s.situation);
    if (s.question) params.set('q', String(s.question.index));
    if (s.question?.follow) params.set('follow', s.attempt ?? s.question.follow.from);
    const m = extractSessionMetrics(s);
    return {
      created: Date.parse(s.createdAt),
      category: kinds[kindOf(s.type)].label,
      coaching: true,
      title: s.question?.text ?? s.project,
      subject: questionKey(s) || s.sessionId || s.project,
      checks: [...(m.silenceCount ? ['긴 침묵'] : []), ...(m.fillersPerMin ? ['필러 후보'] : [])],
      kind: s.question && mode, // One group holds the answers to different questions.
      cue: s.goal.length ? '이번에 집중할 항목 · ' + s.goal.join(' · ') : undefined,
      group: JSON.stringify(['general', s.type, s.situation, scoreGroup(s)]),
      context:
        mode +
        ' · ' +
        (s.question ? s.project : s.situation ||
          ({ presentation: '발표', interview: '면접', free: '자유 주제' } as Record<string, string>)[
            s.type
          ] ||
          s.type),
      href: 'report.html?session=' + encodeURIComponent(s.attempt ?? s.sessionId),
      retry: 'practice.html?' + params,
      mockSessionId: s.mock ? s.sessionId : undefined,
      text: s.answer?.text ?? (s.report.subtitle_segments ?? []).map((x) => x.text).join(' '),
      suggestion: s.report.improvements[0]?.text || s.report.overall_summary,
      media: async () => (await sessionMedia(s, 'replay'))?.blob,
      seconds: m.durationMin * 60,
      speed: m.wpm,
      filler: m.fillersPerMin,
      gaze: m.gazeScore,
      ...getDisplayAxisScores(s.report),
      score: s.report.accuracy_per_axis.some((a) => a.available && a.score != null) ? m.overall : undefined,
      review: !!s.report.improvements.length,
    };
  });
}
async function english(): Promise<Entry[]> {
  return (await historyList()).map(({ created, exam, id, title, question, result, audio }) => ({
    created,
    category: exam === 'opic' ? '오픽' : '토익스피킹',
    title: title.replace(/^(오픽|토익스피킹) · (주제 연습 · )?/, ''),
    context: title.split(' · ').at(-1)! + ' · 음성',
    subject: question,
    checks: [
      ...(result?.feedback?.edits.length ? ['표현 교정'] : []),
      ...(result?.fillers?.length ? ['필러 후보'] : []),
    ],
    group: 'english/' + exam + '/' + question,
    cue: exam === 'opic' ? '이전 방식 답변 · 새 연습은 오픽 연습에서 이어집니다.' : undefined,
    href: 'english.html?' + new URLSearchParams({ exam, id }),
    // Answers of the earlier OPIc drill are kept for review; practising again starts in the current workspace.
    retry: exam === 'opic' ? 'english.html?exam=opic' : 'english.html?' + new URLSearchParams({ exam, question }),
    text: result?.text || '',
    suggestion: result?.feedback?.status === 'withheld' ? undefined : result?.feedback?.revised,
    media: async () => audio,
    review:
      !result?.feedback ||
      ['failed', 'withheld'].includes(result.feedback.status || '') ||
      !!result.feedback.edits.length,
    ...measures(result),
  }));
}
async function toeic(): Promise<Entry[]> {
  const runs = await list();
  if (!runs.length) return [];
  const bank: Question[] = await fetch('/api/toeic')
    .then((r) => (r.ok ? r.json() : []))
    .then((body) => (Array.isArray(body) ? body : []))
    .catch(() => []);
  const questions = new Map(bank.map((q) => [q.id, q]));
  // The run owns the timestamp. Keep the newest take first without changing its review index.
  return runs.flatMap((run) =>
    run.takes
      .map((take, i) => {
        const q = questions.get(take.question);
        const kind = q ? labels[q.kind] : take.question;
        const mode = practiceCondition(run);
        const task = take.confirmed?.task ?? take.result?.task;
        return {
          created: run.created,
          category: '토익스피킹',
          title: kind + (q ? ' · ' + q.set + '회 Q' + q.number : ''),
          subject: take.question,
          picture: q?.image,
          checks: [
            ...(task?.status === 'checked' && task.coverage === false ? ['과제 조건 누락'] : []),
            ...(task?.grammar.length ? ['문법 교정'] : []),
            ...(take.result?.fillers?.length ? ['필러 후보'] : []),
          ],
          cue: q
            ? [
                q.topic,
                run.timed ? '준비 ' + q.prepare + '초 · 답변 ' + q.seconds + '초' : '시간 제한 없이 연습',
              ].join(' · ')
            : undefined,
          context: kind + ' · ' + mode,
          group: 'toeic/' + mode + '/' + (q?.kind ?? take.question),
          href: 'toeic.html#' + new URLSearchParams({ run: run.id, take: String(i) }),
          retry: 'toeic.html?' + new URLSearchParams({ question: take.question, timed: String(run.timed) }),
          text: take.confirmed?.text ?? take.result?.text ?? '',
          suggestion: task?.status === 'checked' ? task.corrected : undefined,
          media: () => audio(take.id),
          review: task?.status !== 'checked' || !task.coverage || !!task.grammar.length,
          ...measures(take.result),
          seconds: take.elapsed / 1000,
        };
      })
      .reverse(),
  );
}

async function interviews(): Promise<Entry[]> {
  const opic = await import('./opic/store');
  return (await opic.list()).flatMap(run => run.end ? run.answers.map((a,i) => {
    const q = run.questions[i];
    const checks = opic.concerns(a,q);
    return {
      created: a.created, category: '오픽', title: q.topic + ' · ' + q.label,
      context: (run.mock ? '모의고사' : '개별 연습') + ' · 음성', subject: q.question_id,
      checks, group: 'opic/' + q.question_id + '/' + q.version, cue: q.subtopic,
      kind: [...new Set([q.topic, q.subtopic, q.label])].filter(Boolean).join(' · '),
      href: opic.reviewUrl(run,i), retry: opic.repeatUrl(q),
      text: a.confirmed?.text ?? a.result?.text ?? '', suggestion: q.evaluation_guidelines,
      media: () => opic.audio(a.id), review: !!checks.length,
      ...measures(a.result), seconds: a.elapsed/1000,
    };
  }) : []);
}

export async function records() {
  const history = readHistory();
  const sources = await Promise.allSettled([general(history.sessions), english(), toeic(), interviews()]);
  const rows = sources
    .flatMap((s) => (s.status === 'fulfilled' ? s.value : []))
    .filter((row) => Number.isFinite(row.created))
    .sort((a, b) => b.created - a.created);
  return { rows, partial: history.partial || sources.some((s) => s.status === 'rejected') };
}

export function rowLabel(row: Entry) {
  const title = document.createElement('strong');
  title.textContent = row.title;
  const caption = document.createElement('small');
  caption.textContent =
    row.category +
    ' · ' +
    new Date(row.created).toLocaleString('ko-KR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  return [title, caption];
}
