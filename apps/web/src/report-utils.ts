import type { AxisAccuracy, ComprehensiveReport } from './review/types';
import type { CompletedSession } from './session-store';

export function formatTimeShort(seconds: number): string {
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return mins > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : `${secs}s`;
}

export function getAxisScore(report: ComprehensiveReport, axis: string): number | null {
  const item = report.accuracy_per_axis.find((entry) => entry.axis === axis && entry.available);
  return item ? item.score : null;
}

// Keep readable reports and their original storage intact when one measurement is corrupt.
export function deliveryAggregate(session: CompletedSession) {
  const event = session.events?.find(e => e.kind === 'aggregate');
  const measurement = (value?: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  return {
    hasMetrics: !!event?.metrics,
    seconds: measurement(event?.t_end),
    wpm: measurement(event?.metrics?.avg_wpm),
    fillersPerMin: measurement(event?.metrics?.filler_per_min),
  };
}

export function average(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

export function getDisplayAxisScores(report: ComprehensiveReport): {
  verbal: number | null;
  prosody: number | null;
  nonverbal: number | null;
} {
  return {
    verbal: average([getAxisScore(report, 'logic')]),
    prosody: average([getAxisScore(report, 'delivery')]),
    nonverbal: average([
      getAxisScore(report, 'gaze'),
      getAxisScore(report, 'posture'),
      getAxisScore(report, 'expression'),
      getAxisScore(report, 'gesture'),
    ]),
  };
}

export function estimateSessionDuration(report: ComprehensiveReport): number {
  const timelineMax = Math.max(0, ...report.score_timeline.map((sample) => sample.t));
  const momentMax = Math.max(
    0,
    ...report.annotated_moments.map((moment) => moment.t + (moment.duration_s ?? 0)),
  );
  const clipMax = Math.max(0, ...report.evidence_clips.map((clip) => clip.t_end));
  return Math.max(timelineMax, momentMax, clipMax);
}

export function scoreGroup(session: CompletedSession) {
  const axes = session.report.accuracy_per_axis
    .filter((a) => a.available && a.score != null)
    .map((a) => a.axis)
    .sort();
  return [session.mode ?? session.source, ...axes].join('/');
}

export function comparable(sessions: CompletedSession[]) {
  if (!sessions.length) return [];
  const key = scoreGroup(sessions[0]);
  return sessions.filter((s) => scoreGroup(s) === key);
}

export function questionKey(row: CompletedSession) {
  const q = row.question;
  return q ? JSON.stringify([row.sessionId, q.index, q.follow?.base ?? q.text, q.follow?.id ?? '', q.text]) : '';
}

export function findPreviousSession(
  sessions: CompletedSession[],
  current: CompletedSession,
): CompletedSession | null {
  const siblings = sessions
    .filter(
      (session) =>
        session.createdAt < current.createdAt &&
        (current.question || session.project === current.project) &&
        questionKey(session) === questionKey(current) &&
        scoreGroup(session) === scoreGroup(current),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return siblings[0] ?? null;
}

export function findAxis(report: ComprehensiveReport, axis: string): AxisAccuracy | null {
  return report.accuracy_per_axis.find((entry) => entry.axis === axis) ?? null;
}

export function getTopMoments(report: ComprehensiveReport, limit = 3) {
  return report.annotated_moments
    .filter((m) => m.impact < 0)
    .sort((a, b) => a.impact - b.impact)
    .slice(0, limit);
}
