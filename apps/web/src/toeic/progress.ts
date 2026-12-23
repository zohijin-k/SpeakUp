import { editHtml as edit, esc, marked, regions, type Edit } from '../transcript';
import { recommendation } from './examples';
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
  confirm: () => void;
  // Earlier takes of the same question under the same condition.
  compare?: () => void;
  attempts: number;
}
// Give a practice cue even when the recognizer cannot support a grammar or
// coverage judgment. Never promote an automatic transcript to a confirmed one.
function practiceCue(r: Grade, q: Question, hasAction: boolean): [string, string] {
  if (r.review?.state === 'silent' || r.review?.state === 'quiet')
    return [
      r.review.state === 'silent' ? '목소리가 녹음되지 않았어요' : '목소리가 너무 작게 들려요',
      '마이크를 조금 가까이 두고 첫 문장을 말해 보세요. 지금은 다음 문제로 넘어가도 돼요.',
    ];
  if (!r.text.trim() || r.review?.state === 'undecoded')
    return [
      '영어 답변을 알아듣지 못했어요',
      '첫 단어부터 또렷하게 말해 보세요. 이번 녹음은 문법을 평가하지 않았어요.',
    ];

  const gap = r.gaps?.filter(([a, b]) => b - a >= 1.5).sort(([a, b], [c, d]) => d - c - (b - a))[0];
  if (gap)
    return [
      '긴 멈춤을 한 번 줄여 보세요',
      '녹음 ' +
        gap[0].toFixed(1) +
        '초부터 ' +
        (gap[1] - gap[0]).toFixed(1) +
        '초 동안 단어 사이가 비었어요. ' +
        (q.kind === 'read'
          ? '쉼표에서는 짧게 쉬고 다음 구절을 이어 읽어 보세요.'
          : '다음 문장을 짧게 시작하면 흐름을 이어 가기 쉬워요.'),
    ];
  const evidence = r.task.checks.find((c) => c.quote);
  const lead = evidence ? '“' + evidence.quote + '”에서 ' + evidence.label + ' 단서가 들렸어요. ' : '';
  if (q.kind === 'read') {
    const passage = q.prompt.trim().split(/\s+/);
    const heard = r.text.trim().split(/\s+/);
    const token = (word: string) => word.toLowerCase().replace(/[^a-z0-9]/g, '');
    const pivot = passage.findIndex((word, i) => token(word) !== token(heard[i] ?? ''));
    const start = pivot < 0 ? 0 : Math.max(0, pivot - 2);
    const phrase = passage.slice(start, start + 6).join(' ');
    return [
      '이 구절을 한 번에 이어 읽어 보세요',
      '“' +
        phrase +
        '”' +
        (pivot < 0
          ? '에서 중요한 단어를 조금 더 또렷하게 읽어 보세요.'
          : ' 부근이 원문과 다르게 들렸어요. 음성 인식 차이일 수도 있어요.'),
    ];
  }
  if (q.kind === 'photo' && hasAction)
    return [
      '동작에 세부 묘사를 더해 보세요',
      lead + '다음 문장에 손의 움직임이나 주변 사물을 하나 더 담으면 장면이 선명해져요.',
    ];
  const tip = {
    photo: [
      '인물과 동작을 한 문장으로 묶어 보세요',
      '사진 속 한 사람을 골라 “A person is …” 뒤에 보이는 동작을 붙여 보세요.',
    ],
    interview: [
      '첫 문장에서 바로 답해 보세요',
      '짧게 답한 다음 시간이나 장소처럼 구체적인 정보 한 가지를 덧붙여 보세요.',
    ],
    schedule: [
      '일정 이름과 시간을 함께 말해 보세요',
      '일정표의 해당 줄을 보고 “The … starts at …”처럼 한 문장으로 연결해 보세요.',
    ],
    opinion: [
      '의견에 짧은 예시를 붙여 보세요',
      '“I think … because …”로 이유를 말하고 “For example, …”로 경험 하나를 덧붙여 보세요.',
    ],
  }[q.kind];
  return [tip[0], lead + tip[1]];
}

export function feedback(
  panel: HTMLElement,
  r: Grade,
  q: Question,
  confirmed: Take['confirmed'],
  links: ReviewLinks,
) {
  const t = confirmed?.task ?? r.task;
  const text = confirmed?.text || r.text;
  const marks = confirmed ? [] : regions(r);
  const missing = t.checks.filter((c) => !c.quote).map((c) => c.label);
  const first = t.grammar[0];
  const sample = recommendation(q, text);
  const photo = sample && 'full' in sample ? sample.full : undefined;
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
          '곳은 다르게 들렸을 수 있어요. 누르면 녹음을 들을 수 있어요.</p>'
        : ''),
  );
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'link';
  open.textContent = '전사 수정';
  open.onclick = links.confirm;
  said.append(open);

  let title: string, body: string, shown: Edit | undefined;
  if (first) {
    title = confirmed ? '문법 · 먼저 고칠 곳' : '이렇게 말해 보세요';
    body = '';
    shown = first;
  } else if (t.clarity) {
    title = '의미가 모호할 수 있는 표현';
    body = '“' + t.clarity.source + '” · ' + t.clarity.reason;
  } else if (t.status !== 'checked') {
    [title, body] = practiceCue(r, q, !!photo && photo[0] !== sample?.line);
  } else if (t.reading?.changes[0]) {
    title = '원문과 다르게 들린 부분';
    body = t.reading.changes[0] + '\n해당 구절을 앞뒤 단어와 이어 읽어 보세요.';
  } else if (missing.length) {
    title = '답변에서 찾지 못한 내용';
    body =
      missing.join(' · ') + '\n이 내용을 한 문장으로 덧붙여 보세요. 다른 표현은 인식하지 못할 수 있어요.';
  } else {
    const evidence = t.checks.find((c) => c.quote);
    title = t.reading ? '원문과 일치하게 들렸어요' : '질문에서 요구한 내용을 담았어요';
    body = t.reading
      ? '원문 ' + t.reading.total + '단어가 모두 일치해요. 다음에는 문장의 핵심 단어에 강세를 줘 보세요.'
      : evidence
        ? '“' + evidence.quote + '”에서 ' + evidence.label + ' 단서가 들렸어요. 다음 문제로 넘어가도 좋아요.'
        : '검사한 문법 규칙에서 고칠 점을 찾지 못했어요.';
  }
  const focus = part(
    'focus',
    '<span class="kicker">핵심 피드백</span><h2>' +
      esc(title) +
      '</h2>' +
      (body ? '<p>' + esc(body) + '</p>' : '') +
      (shown ? edit(shown) : ''),
  );
  if (
    !confirmed &&
    t.status !== 'checked' &&
    text.trim() &&
    !['silent', 'quiet', 'undecoded'].includes(r.review?.state ?? '')
  ) {
    const note = document.createElement('small');
    note.textContent = '일부만 인식해 전체 답변은 채점하지 않았어요.';
    focus.append(note);
  }
  flow.prepend(focus);

  if (sample) {
    const name = photo ? '추천 문장' : q.kind === 'read' ? '끊어 읽기 예시' : '예시 답변';
    const box = part(
      'model-answer',
      '<h2>' +
        name +
        ' <small>' +
        q.seconds +
        '초 연습</small></h2>' +
        '<p class="spoken" lang="en">' +
        esc(sample.line) +
        '</p><p class="model-tip">' +
        esc(sample.tip) +
        '</p>',
    );
    if (photo) {
      const example = document.createElement('details');
      example.innerHTML =
        '<summary>사진 묘사 전체 예시 보기</summary><p lang="en">' +
        photo.map((line) => (line === sample.line ? '<mark>' + esc(line) + '</mark>' : esc(line))).join(' ') +
        '</p><small>인물과 동작을 먼저 말하고, 가까운 사물에서 배경으로 시선을 옮겨 보세요.</small>';
      box.append(example);
    }
    // Keep long answers out of the way of the learner's own transcript.
    if (photo) focus.after(box);
  }

  // Corrections beyond the headline. A corrected or polished answer is shown only when it differs.
  const more = t.grammar.filter((e) => e !== shown);
  const corrected = t.grammar.length && t.corrected && t.corrected !== text ? t.corrected : '';
  const polished =
    t.status === 'checked' && t.spoken && t.spoken !== text && t.spoken !== corrected ? t.spoken : '';
  const fixes =
    (more.length
      ? '<h2>' +
        (confirmed ? '문법 교정' : '문법 후보') +
        (confirmed ? '' : ' <small>자동 인식 기준</small>') +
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
    (polished
      ? '<h2>다듬은 답변 <small>내 표현 활용</small></h2><p class="spoken" lang="en">' +
        esc(polished) +
        '</p>'
      : '') +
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
      '인식이 다른 부분만 선택해서 고칠 수 있어요. 문법 규칙만으로 모든 오류를 찾을 수는 없습니다.',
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
  const notes = t.notes.filter((note) => !note.includes('자동 전사를 먼저 확인'));
  if (notes.length) line(panel, '검토 범위와 확인할 점', notes.join('\n'));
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
