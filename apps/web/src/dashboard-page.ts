import { records, rowLabel, type Entry } from './recent-practice';
import { getActiveUser, scoped } from './app-api';
import { playable, soundtrack } from './playback';
import { onInterviewErased, unfinishedAnalyses } from './session-store';

const el = (id: string) => document.getElementById(id)!;
const select = (id: string) => el(id) as HTMLSelectElement;
function link(id: string, href: string, text: string) {
  const a = el(id) as HTMLAnchorElement;
  a.href = href;
  a.textContent = text;
}
function add(tag: string, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  el('preview').append(node);
}
onInterviewErased(() => location.reload());
const { rows, partial } = await records();
if (!rows.length && !partial) {
  el('reports').classList.add('no-records');
  el('growth').classList.add('no-records');
}
function activitySummary(entries: Entry[]) {
  const days = new Set(entries.map((row) => new Date(row.created).toDateString()));
  const cursor = new Date(entries[0].created);
  let streak = 0;
  while (days.has(cursor.toDateString())) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  const seconds = entries.reduce((total, row) => total + (row.seconds || 0), 0);
  const duration =
    seconds > 0
      ? ' · 약 ' + (seconds < 60 ? Math.ceil(seconds) + '초' : Math.round(seconds / 60) + '분')
      : '';
  return '답변 ' + entries.length + '개' + duration + ' · 최근 연습까지 ' + streak + '일 연속';
}
el('count').textContent = partial
  ? '일부 기록을 불러오지 못했습니다.'
  : rows.length
    ? activitySummary(rows)
    : '첫 연습을 시작해 보세요.';
const [waiting, ...more] = unfinishedAnalyses();
if (waiting) {
  const resume = document.createElement('a');
  resume.className = 'link';
  resume.href =
    'loading.html?' +
    new URLSearchParams({
      session: waiting.sessionId,
      attempt: waiting.attempt ?? waiting.sessionId,
      source: waiting.source,
    });
  resume.textContent = '분석을 마치지 못한 녹음 ' + (more.length + 1) + '개 →';
  el('count').append(' · ', resume);
}
let url = '';
let current: Entry | undefined;
function release() {
  current = undefined;
  el('preview').querySelector('audio,video')?.remove();
  if (url) URL.revokeObjectURL(url);
  url = '';
}
for (const event of ['workspaceleave', 'pagehide']) window.addEventListener(event, release);
async function show(row?: Entry) {
  release();
  current = row;
  const panel = el('preview');
  panel.replaceChildren();
  panel.scrollTop = 0;
  if (!row) {
    add('h2', '아직 저장된 답변이 없어요.');
    add('p', '연습을 마치면 녹음과 함께 피드백을 확인할 수 있어요.');
    link('retry', 'create-project.html?mode=existing', '기존 세션');
    link('open', 'create-project.html', '새 연습');
    return;
  }
  add('small', row.category + ' · ' + new Date(row.created).toLocaleString('ko-KR'));
  add('h2', row.title);
  link('retry', row.retry, '다시 연습하기');
  link('open', row.href, row.coaching ? '리포트 보기' : '답변 복습');
  if (localStorage.getItem(scoped('speakup-hide-preview')) === 'true') {
    add('p', '미리보기가 꺼져 있어요. 마이페이지의 개인정보·미디어에서 변경할 수 있습니다.');
    return;
  }
  const earlier = rows
    .slice(rows.indexOf(row) + 1)
    .find((other) => other.group === row.group && other.subject === row.subject);
  const player = document.createElement('div');
  panel.append(player);
  const stats = document.createElement('div');
  stats.className = 'stats';
  for (const [label, key, unit] of [
    ['말하기 속도', 'speed', 'WPM'],
    ['필러율', 'filler', '회/분'],
    ['무음 비율', 'silence', '%'],
  ] as const) {
    const cell = document.createElement('small');
    const strong = document.createElement('strong');
    strong.textContent = format(row[key], unit);
    cell.append(label, strong);
    if (earlier) cell.append('이전 ' + format(earlier[key], unit));
    stats.append(cell);
  }
  panel.append(stats);
  if (earlier) {
    const details = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = '이전 답변 비교 · ' + new Date(earlier.created).toLocaleDateString('ko-KR');
    const text = document.createElement('p');
    text.textContent = earlier.text || '전사 없음';
    const previous = document.createElement('a');
    previous.className = 'link';
    previous.href = earlier.href;
    previous.textContent = '이전 녹음 열기 →';
    details.append(label, text, previous);
    panel.append(details);
  }
  if (row.text) {
    add('h3', '내 답변');
    add('p', row.text);
  }
  if (row.suggestion && row.suggestion !== row.text) {
    add('h3', row.group.startsWith('opic/') ? '연습 방향' : row.coaching ? '코칭' : '교정 답변');
    add('blockquote', row.suggestion);
  }

  const blob = await row
    .media()
    .then((x) => x && playable(x))
    .catch(() => undefined);
  if (!player.isConnected || current !== row || !getActiveUser()) return;
  if (!blob) {
    player.textContent = '저장된 미디어를 열 수 없습니다.';
    return;
  }
  const media = document.createElement(blob.type.startsWith('video/') ? 'video' : 'audio');
  media.controls = true;
  media.preload = 'metadata';
  media.src = url = URL.createObjectURL(blob);
  player.append(media);
  if (media instanceof HTMLVideoElement) soundtrack(media)(blob);
}
function filter() {
  const list = el('recent-sessions');
  const box = select('filter');
  const filtered = rows.filter(
    (r) => box.selectedIndex === 0 || (box.selectedIndex === 1 ? r.review : r.category === box.value),
  );
  const picker = select('record-picker');
  picker.replaceChildren();
  picker.disabled = !filtered.length;
  picker.onchange = () => list.querySelectorAll('button')[picker.selectedIndex]?.click();
  list.replaceChildren();
  for (const [index, row] of filtered.entries()) {
    const date = new Date(row.created).toLocaleString('ko-KR', {
      hour12: false,
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    picker.add(new Option(row.title + ' · ' + date, String(index)));
    const b = document.createElement('button');
    const [title, caption] = rowLabel(row);
    if (row.review) caption.append(' · 복습 필요');
    b.append(title, caption);
    b.onclick = () => {
      list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-pressed', 'true');
      picker.selectedIndex = index;
      void show(row);
    };
    list.append(b);
  }
  if (!filtered.length) {
    list.textContent = partial ? '기록을 불러오지 못했습니다.' : '표시할 기록이 없습니다.';
    picker.add(new Option(list.textContent));
    void show();
  } else list.querySelector('button')!.click();
}
const metrics = {
  speed: ['말하기 속도', 'WPM', '분당 단어 수'],
  filler: ['필러율', '회/분', '녹음 1분당 필러 후보 횟수'],
  silence: ['무음 비율', '%', '녹음에서 −45 dBFS 미만으로 0.7초 이상 이어진 구간의 비율'],
  score: ['종합 점수', '점', '같은 모드와 평가 항목의 말하기 코칭 점수'],
  verbal: ['언어 표현', '점', '논리 항목을 측정한 말하기 코칭 점수'],
  prosody: ['전달력', '점', '전달력을 측정한 말하기 코칭 점수'],
  nonverbal: ['비언어 표현', '점', '시선·자세·표정·동작 중 측정한 항목의 평균'],
  gaze: ['시선 안정', '점', '시선을 측정한 말하기 코칭의 시선 점수'],
};
function format(n: number | null | undefined, unit: string) {
  return n == null || !Number.isFinite(n) ? '—' : Number(n.toFixed(1)) + ' ' + unit;
}
const groups = new Map<string, Entry[]>();
for (const row of rows) {
  if (!groups.has(row.group)) groups.set(row.group, []);
  groups.get(row.group)!.unshift(row);
}
const group = select('group');
const metric = select('metric');
for (const [key, items] of groups)
  group.add(new Option(items[0].category + ' · ' + (items[0].kind ?? items[0].context) + ' · ' + items.length + '회', key));
for (const [key, [name]] of Object.entries(metrics)) metric.add(new Option(name, key));
if (!group.length) group.add(new Option('저장된 기록 없음', ''));
group.disabled = !groups.size;
function draw() {
  if (el('growth').hidden) return;
  const items = groups.get(group.value) || [];
  const counts = new Map<string, number>();
  for (const item of items) for (const check of item.checks) counts.set(check, (counts.get(check) || 0) + 1);
  const frequent = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
  el('pattern').textContent = frequent ? '반복 확인 · ' + frequent[0] + ' ' + frequent[1] + '회' : '';
  for (const option of metric.options) {
    const key = option.value as keyof typeof metrics;
    option.hidden = items.length > 0 && !items.some((item) => Number.isFinite(item[key]));
    option.disabled = option.hidden;
  }
  const firstAvailable = Array.from(metric.options).find((opt) => !opt.disabled);
  if (metric.selectedOptions[0]?.disabled && firstAvailable) metric.value = firstAvailable.value;
  metric.disabled = !firstAvailable || !items.length;
  const key = metric.value as keyof typeof metrics;
  const [name, unit, definition] = metrics[key];
  const values = items.map((item) => item[key]);
  const valid = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  const graph = el('graph');
  graph.replaceChildren();
  // What the axes mean, which attempts are compared, and how many of them carry this measurement.
  el('definition').textContent = items.length
    ? name + ' (' + unit + ') · ' + definition + ' · 같은 유형 ' + items.length + '회 중 ' + valid.length + '회 측정'
    : definition;
  el('value').textContent = format(valid.at(-1), unit);
  el('first').textContent = format(values[0], unit);
  el('last').textContent = format(values.at(-1), unit);
  const mean = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : undefined;
  el('note').textContent = '평균 ' + format(mean, unit) + ' · ' + valid.length + '회 측정';
  link('repeat', items.at(-1)?.retry ?? 'create-project.html', items.length ? '재연습' : '첫 연습 시작');
  if (valid.length < 2) {
    graph.textContent =
      items.length > 1 && !valid.length
        ? '이 유형에서 측정한 값이 없어요.'
        : '같은 유형에서 두 번 이상 측정하면 변화가 표시돼요.';
    return;
  }
  const width = graph.clientWidth,
    height = graph.clientHeight;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', name + ' · ' + values.map((v) => format(v, unit)).join(', '));
  function mark(tag: string, attrs: Record<string, string | number>, text = '') {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    node.textContent = text;
    svg.append(node);
    return node;
  }
  // Round axis steps (1, 2, 2.5 or 5 times a power of ten) so every label is a readable number.
  const ticks = height < 110 ? 1 : height < 170 ? 2 : 4;
  const rough = Math.max(...valid, unit === '점' ? 100 : 0.5) / ticks;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m >= rough)!;
  const top = step * ticks;
  const y = (n: number) => height - 32 - (n / top) * (height - 62);
  for (let i = 0; i <= ticks; i++) {
    const n = step * i;
    mark('line', { x1: 44, x2: width - 20, y1: y(n), y2: y(n), stroke: 'var(--border)' });
    mark('text', { x: 36, y: y(n) + 5, 'text-anchor': 'end' }, String(+n.toFixed(2)));
  }
  mark('text', { x: 8, y: 14, class: 'unit' }, unit);
  let previous: [number, number] | undefined;
  values.forEach((v, i) => {
    const x = 48 + (i / (values.length - 1)) * (width - 70);
    if (i === 0 || i === values.length - 1 || values.length < width / 60)
      mark('text', { x, y: height - 6, 'text-anchor': 'middle' }, i + 1 + '회');
    if (v == null || !Number.isFinite(v)) {
      previous = undefined;
      return;
    }
    if (previous)
      mark('line', {
        x1: previous[0],
        x2: x,
        y1: previous[1],
        y2: y(v),
        stroke: 'var(--accent)',
        'stroke-width': 3,
      });
    const dot = mark('circle', {
      cx: x,
      cy: y(v),
      r: 5,
      fill: 'var(--accent)',
      stroke: 'white',
      'stroke-width': 2,
    });
    const title = document.createElementNS(ns, 'title');
    title.textContent = i + 1 + '회 · ' + format(v, unit);
    dot.append(title);
    previous = [x, y(v)];
  });
  graph.append(svg);
}
metric.onchange = group.onchange = draw;
new ResizeObserver(draw).observe(el('graph'));
select('filter').onchange = filter;
const views = document.querySelectorAll<HTMLButtonElement>('[data-view]');
function switchView() {
  const growth = location.hash === '#growth';
  el('reports').hidden = growth;
  el('growth').hidden = !growth;
  for (const b of views) b.setAttribute('aria-pressed', String(!el(b.dataset.view!).hidden));
  if (growth) {
    release();
    draw();
  } else filter();
}
views.forEach(
  (b) =>
    (b.onclick = () => {
      location.hash = b.dataset.view!;
    }),
);
window.onhashchange = switchView;
switchView();
