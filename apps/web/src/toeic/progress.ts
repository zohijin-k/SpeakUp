import { guidance } from '../review-guidance';
import { editHtml as edit, esc, marked, regions, type Edit } from '../transcript';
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
export interface ReviewLinks {
  // Open the recording and transcript editor. `check` marks it as the next step instead of an option.
  confirm: () => void;
  check: boolean;
  // Earlier takes of the same question under the same condition.
  compare?: () => void;
  attempts: number;
}
// Reading order: what I said, what to verify, the one thing to fix first, the correction and its
// reason, then the evidence. Nothing is repeated to fill the panel.
export function feedback(
  panel: HTMLElement,
  r: Grade,
  q: Question,
  confirmed: Take['confirmed'],
  links: ReviewLinks,
) {
  const t = confirmed?.task ?? r.task;
  const text = confirmed?.text || r.text;
  const check = confirmed ? '' : guidance(r);
  const marks = confirmed ? [] : regions(r);
  const missing = t.checks.filter((c) => !c.quote).map((c) => c.label);
  const first = t.grammar[0];
  const flow = document.createElement('div');
  flow.className = 'review-flow';
  const part = (name: string, html: string) => {
    const s = document.createElement('section');
    s.className = name;
    s.innerHTML = html;
    flow.append(s);
    return s;
  };
  const said = part(
    'said',
    '<h2>내 답변 <small>' +
      (confirmed ? '확인한 전사' : '자동 전사') +
      '</small></h2><p class="spoken" lang="en">' +
      (confirmed ? esc(text) : text ? marked(r) : '인식된 발화 없음') +
      '</p>' +
      (marks.length
        ? '<p class="hint">밑줄 친 ' +
          marks.length +
          '곳은 인식이 불확실합니다. 누르면 그 부분의 녹음을 들을 수 있어요.</p>'
        : ''),
  );
  const open = document.createElement('button');
  open.type = 'button';
  open.className = links.check ? 'btn' : 'link';
  open.textContent = links.check ? '녹음과 전사 확인' : '전사 수정';
  open.onclick = links.confirm;
  if (!links.check) said.append(open);

  let title: string,
    body: string,
    shown: Edit | undefined;
  if (check) {
    title = '전사부터 확인하세요';
    body = marks.length
      ? (r.review?.state === 'repeated'
          ? '다시 인식해도 같은 전사였지만 과제 근거를 찾지 못했습니다. '
          : '') + '표시한 단어를 녹음과 비교해 전사를 확정하면 답변 전체를 다시 검토합니다.'
      : check;
  } else if (first) {
    title = confirmed ? '문법 · 먼저 고칠 곳' : '문법 후보 · 먼저 볼 곳';
    body = '';
    shown = first;
  } else if (t.clarity) {
    title = '의미가 모호할 수 있는 표현';
    body = '“' + t.clarity.source + '” · ' + t.clarity.reason;
  } else if (t.status !== 'checked') {
    title = '판단을 보류했습니다';
    body = '근거가 부족해 요구 충족 여부를 판단하지 않았습니다. 질문에 직접 답한 부분부터 다시 말해 보세요.';
  } else if (t.reading?.changes[0]) {
    title = '원문과 다르게 읽은 부분';
    body = t.reading.changes[0];
  } else if (missing.length) {
    title = '답변에서 찾지 못한 내용';
    body = missing.join(' · ') + '\n다른 표현으로 말했다면 녹음과 대조해 보세요.';
  } else {
    title = '고칠 점을 찾지 못했습니다';
    body = '검사한 문법 규칙과 요구 단서 기준입니다. 발음은 평가하지 않습니다.';
  }
  const focus = part(
    'focus',
    '<span class="kicker">핵심 피드백</span><h2>' +
      esc(title) +
      '</h2>' +
      (body ? '<p>' + esc(body) + '</p>' : '') +
      (shown ? edit(shown) : ''),
  );
  // When the transcript has to be verified first, that is the action of the headline itself.
  if (links.check) focus.append(open);

  // Corrections beyond the headline. A corrected or polished answer is shown only when it differs.
  const more = t.grammar.filter((e) => e !== shown);
  const corrected = t.grammar.length && t.corrected && t.corrected !== text ? t.corrected : '';
  const polished =
    t.status === 'checked' && t.spoken && t.spoken !== text && t.spoken !== corrected ? t.spoken : '';
  const fixes =
    (more.length
      ? '<h2>' +
        (confirmed ? '문법 교정' : '문법 후보') +
        (confirmed ? '' : ' <small>전사 확인 전</small>') +
        '</h2>' +
        more.map((e) => edit(e)).join('')
      : '') +
    (corrected ? '<h2>교정한 문장</h2><p class="spoken" lang="en">' + esc(corrected) + '</p>' : '') +
    (t.clarity && !title.startsWith('의미')
      ? '<h2>의미 확인</h2><p>“' + esc(t.clarity.source) + '” · ' + esc(t.clarity.reason) + '</p>'
      : '') +
    (t.style.length
      ? '<h2>선택 표현 <small>고치지 않아도 됩니다</small></h2>' + t.style.map((e) => edit(e)).join('')
      : '') +
    (polished ? '<h2>다듬은 답변 <small>내 표현 활용</small></h2><p class="spoken" lang="en">' + esc(polished) + '</p>' : '') +
    (q.kind === 'read' ? '<h2>읽을 원문</h2><p class="spoken" lang="en">' + esc(q.prompt) + '</p>' : '');
  if (fixes) part('fix', fixes);
  if (links.compare) {
    const compare = document.createElement('button');
    compare.type = 'button';
    compare.className = 'link';
    compare.textContent = '같은 문항 답변 ' + links.attempts + '개 비교 →';
    compare.onclick = links.compare;
    flow.append(compare);
  }
  panel.append(flow);

  const details = document.createElement('details');
  const label = document.createElement('summary');
  label.textContent = '분석 근거';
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
  if (t.reading) {
    const d = t.reading;
    line(
      panel,
      '원문과 일치한 단어 ' + d.matched + ' / ' + d.total,
      (d.end ? '끝부분 일치' : '마지막 구절 확인') + '\n' + d.changes.join('\n'),
    );
  }
  if (t.checks.length) {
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
        missing.join(' / ') + '\n다른 표현을 썼다면 녹음과 대조하세요.',
      );
  }
  if (t.notes.length) line(panel, '검토 범위와 확인할 점', t.notes.join('\n'));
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
