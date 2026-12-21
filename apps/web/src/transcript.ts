// Shared transcript review for TOEIC Speaking and OPIc answers.
// The reliability policy itself is unchanged: this module only decides how its result is shown.
import type { Result } from './drills';

export const esc = (value: unknown) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export interface Region {
  word: string;
  start: number;
  end: number;
}
// Words to compare with the recording. Whole-answer states (quiet, undecoded, …) have no single word to
// point at, and older records without a review fall back to the same 0.55 word probability boundary.
export function regions(result: Result): Region[] {
  const info = result.review;
  if (info && ['clear', 'agreed', 'amplified', 'silent', 'quiet', 'poor', 'undecoded', 'unaligned'].includes(info.state))
    return [];
  return info?.regions ?? result.words.filter((w) => w.prob == null || w.prob < 0.55);
}
const span = (r: Region) => r.start.toFixed(1) + '–' + r.end.toFixed(1) + '초';
const cue = (r: Region, label: string) =>
  '<button type="button" class="unsure" data-from="' +
  r.start +
  '" data-to="' +
  r.end +
  '" title="' +
  span(r) +
  ' 구간 듣기" aria-label="' +
  esc(r.word.trim()) +
  ' · 인식이 불확실한 ' +
  span(r) +
  ' 구간 듣기">' +
  label +
  '</button>';
// The automatic transcript as one readable sentence. Only uncertain words become buttons that replay
// their part of the recording, and they are styled as something to check, not as an error.
export function marked(result: Result) {
  const marks = regions(result);
  if (!result.words.length || !marks.length) return esc(result.text || '인식된 발화 없음');
  const used = new Set<Region>();
  const text = result.words
    .map((w) => {
      const hit = marks.find((m) => Math.abs(m.start - w.start) < 0.011 && Math.abs(m.end - w.end) < 0.011);
      if (!hit) return esc(w.word.trim());
      used.add(hit);
      return cue(hit, esc(w.word.trim()));
    })
    .join(' ');
  // A region from an earlier recognition pass may not line up with a word of the final transcript.
  const rest = marks.filter((m) => !used.has(m));
  return text + (rest.length ? ' ' + chips(rest) : '');
}
export function chips(marks: Region[]) {
  return marks.length
    ? '<span class="regions">' +
        marks.map((m) => cue(m, '<small>' + span(m) + '</small> ' + esc(m.word.trim()))).join('') +
        '</span>'
    : '';
}
// Every word with its time and recognition probability. Detail for when the sentence is not enough.
export function wordTable(result: Result) {
  if (!result.words.length) return '<p>시간 정보 없음</p>';
  const marks = regions(result);
  return (
    '<table class="words"><thead><tr><th>시각</th><th>단어</th><th>인식 확률</th></tr></thead><tbody>' +
    result.words
      .map((w) => {
        const hit = marks.some((m) => Math.abs(m.start - w.start) < 0.011);
        return (
          '<tr' +
          (hit ? ' class="check"' : '') +
          '><td>' +
          w.start.toFixed(2) +
          '–' +
          w.end.toFixed(2) +
          '초</td><td lang="en">' +
          esc(w.word.trim()) +
          '</td><td>' +
          (w.prob == null ? '—' : Math.round(w.prob * 100) + '%') +
          (hit ? ' · 확인' : '') +
          '</td></tr>'
        );
      })
      .join('') +
    '</tbody></table>'
  );
}
export interface Edit {
  source: string;
  replacement: string;
  reason: string;
  sentence: string;
}
// One correction: what was said, what to say instead, why, and the sentence it came from.
export const editHtml = (e: Edit) =>
  '<div class="edit"><p><del lang="en">' +
  esc(e.source) +
  '</del><span aria-hidden="true">→</span><ins lang="en">' +
  esc(e.replacement) +
  '</ins></p><p>' +
  esc(e.reason) +
  '</p>' +
  (e.sentence && e.sentence !== e.source ? '<p class="in" lang="en">' + esc(e.sentence) + '</p>' : '') +
  '</div>';
// Replays a marked region with a little context on both sides and stops by itself.
export function listen(root: HTMLElement, audio: () => HTMLMediaElement | null | undefined) {
  let stop: (() => void) | undefined;
  root.addEventListener('click', (e) => {
    const mark = (e.target as Element).closest<HTMLElement>('[data-from]');
    const player = audio();
    if (!mark || !player) return;
    e.preventDefault();
    stop?.();
    const from = Math.max(0, Number(mark.dataset.from) - 0.4),
      to = Number(mark.dataset.to) + 0.4;
    const watch = () => {
      if (player.currentTime >= to) player.pause();
    };
    const done = () => {
      player.removeEventListener('timeupdate', watch);
      player.removeEventListener('pause', done);
      mark.removeAttribute('aria-pressed');
      stop = undefined;
    };
    stop = done;
    const begin = () => {
      player.currentTime = from;
      mark.setAttribute('aria-pressed', 'true');
      player.addEventListener('timeupdate', watch);
      void player
        .play()
        .then(() => player.addEventListener('pause', done, { once: true }))
        .catch(done);
    };
    if (player.readyState) begin();
    else player.addEventListener('loadedmetadata', begin, { once: true });
  });
}
