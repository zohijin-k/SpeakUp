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
  if (confirmed) {
    line(panel, '내가 확인한 전사 · 수동 검토', confirmed.text);
    line(
      panel,
      '원본 보존',
      '전사 탭에 자동 전사를 보관합니다. 측정과 성장 통계에는 원래 분석을 사용합니다.',
    );
  } else {
    line(panel, '실제 답변 · 자동 전사', r.text || '인식된 발화 없음');
    line(
      panel,
      '전사 신뢰도 · 단어 확률 평균',
      (r.confidence == null ? '—' : Math.round(r.confidence * 100) + '%') +
        (r.uncertain.length ? ' · 확인 필요 ' + r.uncertain.join(' ') : ''),
    );
  }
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
  if (t.corrected) {
    for (const [name, edits] of [
      ['필수 문법 교정', t.grammar],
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
    if (t.grammar.length) line(panel, '문법을 고친 답변', t.corrected);
    line(panel, q.seconds + '초 다시 말하기 · 내 표현 활용', t.spoken);
  }
  line(panel, '다음 연습', t.notes.join('\n'));
  if (t.repeated.length) line(panel, '반복 어휘와 표현', t.repeated.join(' · '));
  line(
    panel,
    '시간 활용',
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
export function growth(data: HTMLElement, runs: Run[], lookup: (id: string) => Question) {
  const mocks = runs.filter((r) => r.mode === 'mock');
  line(
    data,
    '실전 완료 ' + mocks.filter((r) => r.complete).length + ' / ' + mocks.length + '회',
    '같은 문항의 첫 시도 → 최근 시도 순서입니다. 기록에 기반한 학습 지표입니다.',
  );
  for (const [kind, label] of Object.entries(labels)) {
    const takes = runs.flatMap((r) => r.takes).filter((t) => lookup(t.question).kind === kind);
    const planned = runs
      .flatMap((r) => (r.complete ? r.questions : r.questions.slice(0, r.takes.length + 1)))
      .filter((id) => lookup(id).kind === kind);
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
      label + ' · ' + planned.length + '회',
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
            results.flatMap((r) => r.fillers ?? []).length +
            '회 · 저음량 ' +
            results.flatMap((r) => r.metrics.quiet).length +
            '구간'
          : '') +
        (trend.length ? '\n' + trend.join('\n') : ''),
    );
  }
  const tasks = runs.flatMap((r) => r.takes.flatMap((t) => (t.result ? [t.result.task] : [])));
  line(data, '반복 문법 오류', frequent(tasks.flatMap((t) => t.grammar.map((e) => e.reason))));
  line(
    data,
    '여러 답변에서 반복한 표현',
    frequent(tasks.flatMap((t) => t.repeated.map((x) => x.split(' × ')[0]))),
  );
}
