import type { Result } from './drills';
import { regions as marks } from './transcript';

export function guidance(result: Result) {
  const info = result.review;
  switch (info?.state) {
    case 'agreed':
    case 'clear':
      return '';
    case 'amplified':
      return '작은 소리를 키워 다시 인식한 결과가 원래 전사와 일치했어요. 원음을 듣고 확인해 주세요.';
    case 'silent':
      return '발화가 감지되지 않았습니다. 다시 녹음해 보세요.';
    case 'quiet':
      return '녹음 신호가 너무 작습니다. 입력 음량을 확인하고 다시 녹음해 보세요.';
    case 'poor':
      return '음량 또는 전사 신뢰도가 낮아 판단을 보류했습니다. 원음을 듣고 전사를 확인해 주세요.';
    case 'undecoded':
      return '소리는 있지만 영어를 인식하지 못했습니다. 원음을 듣고 말한 내용을 입력해 주세요.';
    case 'unaligned':
      return '단어와 녹음 시각을 연결하지 못했습니다. 전사 전체를 확인해 주세요.';
  }
  const regions = marks(result);
  if (!regions.length) return result.uncertain.length ? '확인할 단어 · ' + result.uncertain.join(', ') : '';
  const shortlist = regions
    .slice(0, 3)
    .map((w) => w.start.toFixed(1) + '–' + w.end.toFixed(1) + '초 “' + w.word.trim() + '”');
  return (
    (info?.state === 'repeated'
      ? '재인식도 같지만 과제 근거를 찾지 못했어요. 첫 인식에서 불확실한 구간 · '
      : '녹음과 대조할 구간 · ') +
    shortlist.join(', ') +
    (regions.length > 3 ? ' 외 ' + (regions.length - 3) + '곳' : '')
  );
}

type Edit = { source: string; reason: string; replacement: string };
export function recurring(first: Edit[], last: Edit[]) {
  const edit = first[0];
  if (!edit) return '';
  const count = (items: Edit[]) =>
    items.filter(
      (e) =>
        e.source.toLowerCase() === edit.source.toLowerCase() &&
        e.replacement.toLowerCase() === edit.replacement.toLowerCase(),
    ).length;
  return (
    '확인한 두 답변에서 “' +
    edit.source +
    '” 교정 후보 ' +
    count(first) +
    '회 → ' +
    count(last) +
    '회 · ' +
    edit.reason
  );
}
