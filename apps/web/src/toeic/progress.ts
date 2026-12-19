import { guidance } from '../review-guidance';
import { labels, type Take, type Run, type Question, type Grade } from './store';

function line(panel: HTMLElement, title: string, value: string) {
  const heading = document.createElement('h2'),
    p = document.createElement('p');
  heading.textContent = title;
  p.textContent = value;
  panel.append(heading, p);
}
export function summary(t: Take) {
  const r = t.result;
  return (
    (t.elapsed / 1000).toFixed(1) +
    '초' +
    (!r
      ? ' · 미분석'
      : ' · ' +
        (r.wpm ?? '—') +
        ' WPM · 필러 ' +
        (r.fillers?.length ?? '—') +
        ' · 저음량 ' +
        r.metrics.quiet.length +
        ' · ' +
        (r.task.status !== 'checked'
          ? '판단 보류'
          : (r.task.coverage ? '단서 충족' : '내용 확인') + ' · 문법 ' + r.task.grammar.length))
  );
}
export function feedback(panel: HTMLElement, r: Grade, q: Question, confirmed?: Take['confirmed']) {
  const t = confirmed?.task ?? r.task;
  const grid = document.createElement('div');
  grid.className = 'review-grid';
  const block = (title: string, value: string) => {
    const card = document.createElement('section');
    line(card, title, value);
    grid.append(card);
  };
  const missing = t.checks.filter((c) => !c.quote).map((c) => c.label);
  const edit = t.grammar[0];
  const focus =
    (!confirmed && guidance(r)) ||
    (edit
      ? edit.source + ' → ' + edit.replacement + ' · ' + edit.reason
      : t.clarity
        ? '의미 확인 · “' + t.clarity.source + '” · ' + t.clarity.reason
        : t.status !== 'checked'
          ? '전체 판단 보류 · 질문에 직접 답한 부분부터 다시 말해 보세요.'
          : t.reading?.changes[0]
            ? '원문과 대조 · ' + t.reading.changes[0]
            : missing.length
              ? '단서 확인 · ' + missing[0]
              : '같은 내용을 다른 표현으로 한 번 더 말해 보세요.');
  block(
    confirmed ? '내가 확인한 전사 · 텍스트 분석' : '내 답변 · 자동 전사',
    confirmed?.text || r.text || '인식된 발화 없음',
  );
  block('핵심 오류와 확인할 점', focus);
  if (q.kind === 'read') {
    block('다시 읽을 원문', q.prompt);
  } else if (t.status === 'checked') {
    block('교정 문장', edit ? t.corrected : '확인된 문법 교정 없음');
    block('추천 답변 · 내 표현 활용', t.spoken || '사진·자료와 전사를 대조한 뒤 다시 말해 보세요.');
  }
  panel.append(grid);
  const details = document.createElement('details');
  const label = document.createElement('summary');
  label.textContent = '분석 근거와 다음 연습';
  details.append(label);
  panel.append(details);
  panel = details;
  if (confirmed) {
    line(panel, '원본 보존', '전사·측정 탭과 성장 통계는 원래 녹음과 자동 전사를 사용합니다.');
  } else {
    line(
      panel,
      '전사 신뢰도 · 단어 확률 평균',
      (r.confidence == null ? '—' : Math.round(r.confidence * 100) + '%') +
        (r.uncertain.length ? ' · 확인 필요 ' + r.uncertain.join(' ') : ''),
    );
  }
  if (!confirmed && t.spoken)
    line(
      panel,
      '전사 기반 초안',
      '녹음과 다른 부분이 있으면 전사 탭에서 먼저 수정하세요. 문법 규칙만으로 모든 오류를 찾을 수는 없습니다.',
    );
  if (t.clarity)
    line(panel, '의미 확인 · 표현이 모호할 수 있어요', '“' + t.clarity.source + '” · ' + t.clarity.reason);
  if (t.reading) {
    const d = t.reading;
    line(
      panel,
      '원문과 일치한 단어 ' + d.matched + ' / ' + d.total,
      (d.end ? '끝부분 일치' : '마지막 구절 확인') + '\n' + d.changes.join('\n'),
    );
  }
  if (t.checks.length) {
    const missing = t.checks.filter((c) => !c.quote);
    line(
      panel,
      '요구사항별 전사 근거',
      t.checks
        .filter((c) => c.quote)
        .map((c) => c.label + ' · “' + c.quote + '”')
        .join('\n') || '일치하는 단서 없음',
    );
    if (missing.length)
      line(
        panel,
        '보충하거나 다시 확인할 내용',
        missing.map((c) => c.label).join(' / ') + '\n다른 표현을 썼다면 녹음과 대조하세요.',
      );
  }
  if (t.corrected || t.grammar.length || t.style.length) {
    for (const [name, edits] of [
      [confirmed ? '문법 교정' : '전사 기반 문법 후보', t.grammar],
      ['선택 표현', t.style],
    ] as const) {
      line(
        panel,
        name,
        edits
          .map((e) => e.source + ' → ' + e.replacement + '\n' + e.sentence + '\n' + e.reason)
          .join('\n\n') || '확인된 교정 없음',
      );
    }
  }
  line(panel, '다음 연습', t.notes.join('\n'));
  if (t.repeated.length) line(panel, '반복 어휘와 표현', t.repeated.join(' · '));
  line(
    panel,
    '원본 녹음 · 시간 활용',
    '단어 구간 합계 ' +
      (r.task.active ?? '—') +
      '초 · 녹음 ' +
      r.metrics.seconds +
      '초 · ' +
      (r.wpm ?? '—') +
      ' WPM',
  );
}
function frequent(items: string[]) {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return (
    [...counts]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([v, n]) => v + ' × ' + n)
      .join('\n') || '—'
  );
}
export function practiceCondition(run: Run) {
  return run.mode === 'mock' ? '모의고사' : run.timed ? '집중 연습' : '시간 제한 없음';
}
export function growth(data: HTMLElement, runs: Run[], lookup: (id: string) => Question) {
  const mocks = runs.filter((r) => r.mode === 'mock');
  line(
    data,
    '실전 완료 ' + mocks.filter((r) => r.complete).length + ' / ' + mocks.length + '회',
    '같은 문항의 첫 시도 → 최근 시도 순서입니다. 기록에 기반한 학습 지표입니다.',
  );
  for (const condition of new Set(runs.map(practiceCondition))) {
    const subset = runs.filter((run) => practiceCondition(run) === condition);
    for (const [kind, label] of Object.entries(labels)) {
      const takes = subset.flatMap((r) => r.takes).filter((t) => lookup(t.question).kind === kind);
      const planned = subset
        .flatMap((r) => (r.complete ? r.questions : r.questions.slice(0, r.takes.length + 1)))
        .filter((id) => lookup(id).kind === kind);
      if (!planned.length) continue;
      const results = takes.flatMap((t) => (t.result ? [t.result] : []));
      const checked = results.filter((r) => r.task.coverage !== null);
      const rates = results.flatMap((r) => (r.wpm === null ? [] : [r.wpm]));
      const trend = [...new Set(takes.map((t) => t.question))].flatMap((id) => {
        const group = takes.filter((t) => t.question === id);
        if (group.length < 2) return [];
        const q = lookup(id);
        return [q.set + '회 ' + q.number + '번\n' + summary(group.at(-1)!) + '\n→ ' + summary(group[0])];
      });
      line(
        data,
        condition + ' · ' + label + ' · ' + planned.length + '회',
        '녹음 완료 ' +
          takes.length +
          ' · 요구 단서 충족 ' +
          checked.filter((r) => r.task.coverage).length +
          ' / ' +
          checked.length +
          ' · 미분석 및 보류 ' +
          (takes.length - checked.length) +
          (results.length
            ? '\n평균 ' +
              (rates.length ? Math.round(rates.reduce((a, b) => a + b) / rates.length) : '—') +
              ' WPM · 필러 후보 ' +
              (results.some((r) => r.fillers != null)
                ? results.flatMap((r) => r.fillers ?? []).length
                : '—') +
              '회 · 저음량 ' +
              results.flatMap((r) => r.metrics.quiet).length +
              '구간'
            : '') +
          (trend.length ? '\n' + trend.join('\n') : ''),
      );
    }
  }
  const tasks = runs.flatMap((r) => r.takes.flatMap((t) => (t.result ? [t.result.task] : [])));
  line(data, '반복 문법 오류', frequent(tasks.flatMap((t) => t.grammar.map((e) => e.reason))));
  line(
    data,
    '여러 답변에서 반복한 표현',
    frequent(tasks.flatMap((t) => t.repeated.map((x) => x.split(' × ')[0]))),
  );
}
