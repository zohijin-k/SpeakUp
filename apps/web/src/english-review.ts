import type { Result } from './drills';
const panel = document.getElementById('data')!;
function line(title: string, value: string) {
  const heading = document.createElement('h2');
  heading.textContent = title;
  const detail = document.createElement('p');
  detail.textContent = value;
  panel.append(heading, detail);
}
const intervals = (ranges: number[][] | null) =>
  ranges?.map(([a, b]) => a + '–' + b + '초').join(', ') || (ranges ? '없음' : '미측정');
export function review(r: Result, tab: string) {
  panel.replaceChildren();
  panel.scrollTop = 0;
  const m = r.metrics,
    f = r.feedback;
  if (tab === 'text') {
    line('실제 답변 · 자동 전사', r.text || '인식된 발화가 없습니다.');
    line(
      '단어별 구간 · 인식 확률',
      r.words
        .map(
          (w) =>
            w.start.toFixed(2) +
            '–' +
            w.end.toFixed(2) +
            '초  ' +
            w.word.trim() +
            '  ' +
            (w.prob == null ? '—' : Math.round(w.prob * 100) + '%'),
        )
        .join('\n') || '시간 정보 없음',
    );
  } else if (tab === 'signals') {
    // One row per measure: what was measured, by which rule, and the value. Missing data stays unmeasured.
    const rows: [string, string, string][] = [
      ['녹음 시간', '', m.seconds + '초'],
      ['말 속도', '전체 녹음 기준', r.wpm == null ? '미측정' : r.wpm + ' WPM'],
      [
        '필러 후보',
        '문맥 확인 필요',
        r.fillers ? r.fillers.length + '회' + (r.fillers.length ? ' · ' + r.fillers.join(', ') : '') : '미측정',
      ],
      ['저음량 구간', '−45 dBFS 미만 0.7초 이상', intervals(m.quiet)],
      ['단어 사이 공백', '0.7초 이상', intervals(r.gaps)],
      ['억양', '유성음 음높이 10–90백분위', m.pitch == null ? '미측정' : m.pitch + ' 반음'],
      ['음량 중앙값', '', m.volume == null ? '미측정' : m.volume + ' dBFS'],
      ['강세 단서', '상위 10% 경계와 중앙값 차이', m.emphasis == null ? '미측정' : m.emphasis + ' dB'],
    ];
    const list = document.createElement('dl');
    list.className = 'measures';
    for (const [name, rule, value] of rows) {
      const term = document.createElement('dt'),
        detail = document.createElement('dd');
      term.textContent = name;
      if (rule) {
        const small = document.createElement('small');
        small.textContent = rule;
        term.append(small);
      }
      detail.textContent = value;
      list.append(term, detail);
    }
    const scope = document.createElement('p');
    scope.className = 'hint';
    scope.textContent = '강세의 정확성이나 발음 점수는 판단하지 않습니다.';
    panel.append(list, scope);
  } else {
    line(
      '전사 신뢰도 · 단어 확률 평균',
      r.confidence == null
        ? '정보 없음'
        : Math.round(r.confidence * 100) + '% · 실제 정확도와 다를 수 있습니다.',
    );
    if (!f) {
      line(
        '전사 확인 필요',
        r.uncertain.length
          ? '인식이 불확실한 단어가 있어 교정을 보류했습니다. 녹음과 비교해 보세요. ' + r.uncertain.join(', ')
          : '음성 또는 단어 근거가 부족해 해석을 보류했습니다.',
      );
      line('자동 전사', r.text || '인식된 발화 없음');
      return;
    }
    if (r.uncertain.length)
      line('전사 확인 필요', '다음 표현을 포함한 문장은 분석에서 제외했습니다. ' + r.uncertain.join(', '));
    if (f.status === 'failed')
      line('AI 선택 실패', '측정값과 규칙 기반 교정은 유지했습니다. 기존 전사로 다시 시도할 수 있습니다.');
    if (f.advice) line('다음 연습', f.advice);
    if (!f.edits.length) line('문장 구조와 표현', '검사한 규칙에서 교정할 표현을 찾지 못했습니다.');
    for (const edit of f.edits)
      line(edit.source + ' → ' + edit.replacement, edit.sentence + '\n' + edit.reason);
    if (f.edits.length) line('교정한 답변', f.revised);
    // The same sentence is not offered again as a suggestion.
    const again = f.spoken || f.revised;
    if (again && again !== r.text && !(f.edits.length && again === f.revised))
      line('다시 말하기 · 내 표현 활용', again);
    line('내용 보충하기 · 빈칸에 내 경험 넣기', f.scaffold);
    if (f.order) line('전개 순서 · 표현이 등장한 순서', f.order);
    line(
      '주제와 겹치는 어휘',
      f.topic.join(', ') || '직접 겹치는 표현을 찾지 못했습니다. 질문의 주제를 첫 문장에 넣어 보세요.',
    );
    line(
      '내용 구성 · 표현 단서',
      Object.entries(f.markers)
        .map(([k, v]) => k + ' · ' + (v || '단서 없음'))
        .join('\n'),
    );
    line(
      'AI가 선택한 근거 문장',
      f.ai
        ? Object.entries(f.ai)
            .map(([k, v]) => k + ' · ' + v)
            .join('\n') || '선택된 근거가 없습니다.'
        : 'AI 근거가 없어 규칙 분석만 표시합니다.',
    );
    line(
      '논리 전개 · 연결어',
      f.links.join(', ') || '이유나 순서를 나타내는 because, then 등을 활용해 보세요.',
    );
    line(
      '어휘 · 서로 다른 단어 ' + f.distinct + '개',
      Object.entries(f.repeats)
        .map(([k, v]) => k + ' ' + v + '회')
        .join(', ') || '세 번 이상 반복된 검토 대상 어휘 없음',
    );
  }
}
