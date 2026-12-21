import { scoped } from '../app-api';
import { preflight, type Question } from './plan';
import { list, remove, reviewUrl, concerns, route, type Run } from './store';
import { btn, primary, byId, page, esc, note, root } from './ui';
import { check, resume, start } from './live';
import { review } from './review';
import { remaining } from './clock';
const params = new URLSearchParams(location.search);
const surveyKey = scoped('speakup-opic-survey');
let bank: Question[] = [],
  runs: Run[] = [],
  survey: string[] = [],
  level = 3;
let remember = false;
// Ticks made in this visit, kept in memory only so leaving and reopening the survey does not lose them.
let draft: { topics: string[]; keep: boolean } | undefined;
type View =
  | { v: 'home'; mode: number }
  | { v: 'choose'; mode: number; title: string }
  | { v: 'survey'; mock: boolean }
  | { v: 'level' };
// Steps below the lists are history entries, so the browser's back button returns to the previous step.
function enter(view: View) {
  history.pushState({ desk: view, pushed: true }, '', route);
  show(view);
}
function show(view: View) {
  if (view.v === 'home') return home(view.mode);
  if (view.v === 'survey') return surveyPage(view.mock);
  if (view.v === 'level') return levelPage();
  const key = view.mode ? 'label' : 'topic';
  choose(
    view.title,
    bank.filter((q) => q[key] === view.title),
    view.mode,
  );
}
const leave = (mode = 0) => (history.state?.pushed ? history.back() : home(mode));
window.addEventListener('popstate', (e) => {
  // A device check, an answer or a review owns the page. Reload instead of drawing a list over it.
  if (document.body.dataset.state || !bank.length) return location.replace(route);
  show(e.state?.desk ?? { v: 'home', mode: 0 });
});
const recent = () => runs.slice(0, 8).flatMap((r) => r.questions.map((q) => q.question_id));
const setup = () => ({
  level,
  seed: crypto.getRandomValues(new Uint32Array(1))[0],
  survey: remember ? survey : [],
  recent: recent(),
});
const levels = [
  '한두 가지 특징 말하기',
  '일상과 짧은 질문',
  '경험과 요청 전달',
  '사건과 차이 설명',
  '제약이 있는 상황 해결',
  '다른 입장까지 고려하기',
];
const groups = () =>
  Array.from(new Set(bank.filter((q) => q.question_type !== 'intro').map((q) => q.survey_tags[0])));
const tile = (title: string, caption: string, handler: () => unknown) =>
  btn('<strong>' + esc(title) + '</strong><span>' + esc(caption) + '</span>', handler, 'option');
const back = () => btn('연습 목록', () => leave(), 'link');
function tabs(mode: number) {
  return (
    '<nav class="switches" aria-label="오픽 연습 분류">' +
    ['주제별', '유형별', '모의고사', '기록 및 복습']
      .map((label, i) =>
        btn(label, () => home(i), '').replace(
          'type="button"',
          'type="button" aria-pressed="' + (mode === i) + '"',
        ),
      )
      .join('') +
    '</nav>'
  );
}
function home(mode = 0) {
  history.replaceState({ desk: { v: 'home', mode } }, '', route + (mode === 3 ? '&records' : ''));
  if (mode === 2) return surveyPage(true);
  if (mode === 3) return records();
  const key = mode ? 'label' : 'topic';
  const topics = [...new Set(bank.map((q) => q[key]))].sort(
    (a, b) => Number(survey.includes(b)) - Number(survey.includes(a)),
  );
  const active = runs.find((r) => !r.end && r.mock);
  page(
    '오픽',
    (active
      ? '<a class="kicker" href="' +
        reviewUrl(active, 0) +
        '">' +
        (remaining(active.created) ? '중단한 모의고사 열기' : '시간이 끝난 모의고사 확인') +
        ' · ' +
        active.answers.length +
        '문항 저장 →</a>'
      : '') +
      '<div><div class="row"><h2>' +
      (mode ? '어떤 말하기를 연습할까요?' : '어떤 이야기를 해 볼까요?') +
      '</h2>' +
      btn('관심 주제 설정', () => enter({ v: 'survey', mock: false }), 'link') +
      '</div><p>SpeakUp 자체 연습 분류 · 주제나 유형을 고른 뒤 질문의 난이도를 선택하세요.</p></div>' +
      '<section class="tiles choices">' +
      topics
        .map((t) => {
          const questions = bank.filter((q) => q[key] === t);
          return tile(t, (survey.includes(t) ? '관심 주제 · ' : '') + questions.length + '문항', () =>
            enter({ v: 'choose', mode, title: t }),
          );
        })
        .join('') +
      '</section><div class="bar"><a class="link" id="earlier-drill" hidden href="' +
      route +
      '&legacy"></a><a class="link" href="profile.html">시험일과 목표 등급 설정</a></div>',
    tabs(mode),
  );
  // Answers recorded with the earlier two-question drill stay available for replay and review.
  // The link shows only for accounts that hold such answers; all new practice starts from the lists above.
  void import('../drills')
    .then((drills) => drills.historyList())
    .then((saved) => {
      const count = saved.filter((a) => a.exam === 'opic').length;
      const link = document.getElementById('earlier-drill');
      if (!count || !link) return;
      link.textContent = '이전 방식 저장 답변 ' + count + '개';
      link.hidden = false;
    })
    .catch(() => {});
}
function choose(title: string, questions: Question[], mode: number) {
  const ordered = questions
    .slice()
    .sort(
      (a, b) =>
        a.difficulty - b.difficulty ||
        Number(recent().includes(a.question_id)) - Number(recent().includes(b.question_id)),
    );
  page(
    esc(title),
    '<p>질문을 선택하면 청취와 녹음 화면으로 이동합니다. 녹음은 이 브라우저에 저장되며 분석할 때만 서버에 전송됩니다.</p><section class="tiles choices">' +
      ordered
        .map((q) =>
          tile(
            q.subtopic,
            '수준 ' +
              q.difficulty +
              ' · ' +
              (mode ? q.topic : q.label) +
              (recent().includes(q.question_id) ? ' · 최근' : ''),
            () => practice(q),
          ),
        )
        .join('') +
      '</section>',
    btn('목록', () => leave(mode), 'link'),
  );
}
function practice(q: Question) {
  return start(bank, { ...setup(), survey: [], level: q.difficulty }, q);
}
function surveyPage(mock: boolean) {
  const picked = draft?.topics ?? survey;
  page(
    mock ? '실전 모의고사' : '관심 주제',
    '<div><h2>이야기하고 싶은 주제를 골라 주세요</h2><p>실제 신상 정보는 입력하지 마세요. 비워 두면 여러 주제에서 고릅니다. 관심 밖의 일상 상황도 출제됩니다.</p></div>' +
      '<section class="survey">' +
      groups()
        .map(
          (group) =>
            '<section role="group" aria-label="' +
            esc(group) +
            '"><h2>' +
            esc(group) +
            '</h2><div class="bar">' +
            bank
              .filter((q) => q.survey_tags[0] === group && q.question_type === 'describe')
              .map(
                (q) =>
                  '<label><input name="topic" type="checkbox" value="' +
                  esc(q.topic) +
                  '" ' +
                  (picked.includes(q.topic) ? 'checked' : '') +
                  '>' +
                  esc(q.topic) +
                  '</label>',
              )
              .join('') +
            '</div></section>',
        )
        .join('') +
      '</section><p class="line" id="save-note">저장을 해제하면 저장한 관심 설정을 지웁니다. 이미 동의해 보관한 시험별 설문은 해당 기록과 함께 삭제할 수 있습니다. 미동의 시 설문 원본은 보관하지 않습니다.</p>',
    mock ? tabs(2) : back(),
    false,
    '<label class="keep"><input type="checkbox" id="save-survey" aria-describedby="save-note" ' +
      ((draft?.keep ?? remember) ? 'checked' : '') +
      '><span><i>이 계정의 브라우저에 </i>설문 저장<i> 및 재사용</i></span></label><span id="picked" role="status"></span>' +
      primary(mock ? '난이도 선택' : '설정 적용', () => {
        survey = selected();
        remember = (byId('save-survey') as HTMLInputElement).checked;
        if (remember) localStorage.setItem(surveyKey, JSON.stringify(survey));
        else localStorage.removeItem(surveyKey);
        if (!mock) return leave();
        enter({ v: 'level' });
      }),
  );
  const selected = () =>
    Array.from(root.querySelectorAll<HTMLInputElement>('input[name=topic]:checked'), (el) => el.value);
  const sync = () => {
    const topics = selected();
    draft = { topics, keep: (byId('save-survey') as HTMLInputElement).checked };
    byId('picked').textContent = topics.length ? topics.length + '개 선택' : '선택 없음';
  };
  root.querySelector('.paper')!.addEventListener('change', sync);
  sync();
}
function levelPage() {
  page(
    '연습 수준 선택',
    '<p>공식 등급과 무관한 SpeakUp 연습 수준입니다. 7번까지 답한 후 조정할 수 있어요.</p><section class="tiles">' +
      levels
        .map((label, i) =>
          tile('수준 ' + (i + 1), label, () => {
            level = i + 1;
            const config = { ...setup(), survey };
            preflight(bank, config);
            check(
              {
                audio_asset: '/opic/park.mp3',
                prompt: 'Describe a park you like. What does it look like, and what do you usually do there?',
              },
              () => start(bank, config, undefined, remember),
            );
          }),
        )
        .join('') +
      '</section><p>시험과 음성은 이 브라우저에 보관합니다. 종료 후 분석할 때만 서버에 문항 ID와 음성 또는 확인한 전사를 보냅니다.</p>',
    btn('설문 수정', () => leave(2), 'link'),
  );
}
function records() {
  const rows = runs.flatMap((r) =>
    r.end
      ? r.answers.map((a, i) => ({ run: r, i, q: r.questions[i], flags: concerns(a, r.questions[i]) }))
      : [],
  );
  const counts = new Map<string, number>();
  const topics = new Map<string, number>();
  const kinds = new Map<string, number>();
  function count(map: Map<string, number>, name: string) {
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  for (const row of rows) {
    for (const item of new Set(row.flags)) count(counts, item);
    if (row.flags.some((x) => x !== '미복습' && x !== '분석 재시도')) {
      count(topics, row.q.topic);
      count(kinds, row.q.label);
    }
  }
  const priority = rows.filter((r) => r.flags.length).sort((a, b) => weight(b) - weight(a));
  function weight(r: (typeof rows)[number]) {
    return (
      r.flags.reduce((n, f) => n + (f === '미복습' ? 1 : counts.get(f)!), 0) +
      (topics.get(r.q.topic) ?? 0) +
      (kinds.get(r.q.label) ?? 0)
    );
  }
  const recurring = [...topics, ...kinds]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const next = priority[0];
  page(
    '기록 및 복습',
    (recurring.length
      ? '<div><h2>반복해서 확인할 주제와 유형</h2><p>' +
        esc(recurring.map(([k, n]) => k + ' ' + n + '건').join(' · ')) +
        '</p><p>근거 보류나 긴 저음량 구간 등 복습 표시가 두 번 이상 붙은 항목입니다. 실제 실력과 다를 수 있어요.</p></div>'
      : '') +
      (next
        ? '<div><span class="kicker">먼저 확인해 보세요</span><h2>' +
          esc(next.q.topic) +
          ' · ' +
          esc(next.q.label) +
          '</h2><p>' +
          esc(next.flags.map((f) => f + ' (' + counts.get(f) + '회)').join(' · ')) +
          '</p><a class="link" href="' +
          reviewUrl(next.run, next.i) +
          '">추천 답변 복습 →</a></div>'
        : '') +
      '<div><h2>오픽 학습 기록</h2><p>중단한 답변은 SpeakUp의 학습용 복구 기능으로 보존합니다. 모의고사 시간은 계속 흐릅니다.</p></div>' +
      (runs.length
        ? runs
            .map(
              (r) =>
                '<section class="line"><div class="row"><strong>' +
                esc(r.mock ? '모의고사' : r.questions[0].topic + ' · ' + r.questions[0].label) +
                '</strong>' +
                btn(
                  '삭제',
                  async () => {
                    if (confirm('이 기록과 녹음, 시험에 저장된 설문을 삭제할까요?')) {
                      await remove(r);
                      runs = await list();
                      records();
                    }
                  },
                  'link',
                ) +
                '</div><p>' +
                new Date(r.created).toLocaleString('ko-KR') +
                ' · ' +
                esc(r.end || '중단') +
                ' · 답변 ' +
                r.answers.length +
                '개 · 수준 ' +
                r.level +
                (r.delta != null ? ' → ' + (r.level + r.delta) : '') +
                '</p>' +
                (!r.end || r.answers.length
                  ? '<a class="link" href="' +
                    reviewUrl(r, 0) +
                    '">' +
                    (r.end ? '답변 확인' : '보존한 연습 열기') +
                    '</a>'
                  : '') +
                '</section>',
            )
            .join('')
        : '<p>아직 저장한 연습이 없습니다.</p>'),
    tabs(3),
  );
}
async function boot() {
  document.title = '오픽 · SpeakUp';
  page('오픽', '<p>질문을 준비하고 있습니다.</p>');
  runs = await list();
  const saved = localStorage.getItem(surveyKey);
  if (saved) {
    survey = JSON.parse(saved);
    remember = true;
  }
  const response = await fetch('/api/opic');
  if (!response.ok) throw Error('문제은행을 열 수 없습니다.');
  bank = await response.json();
  const run = runs.find((r) => r.id === params.get('run'));
  if (run) {
    if (!run.end) return resume(run, bank);
    if (run.answers.length) return review(run, runs, bank, Number(params.get('take')) || 0);
    return records();
  }
  const q = bank.find((q) => q.question_id === params.get('practice'));
  if (q) return practice(q);
  home(params.has('records') ? 3 : 0);
}
boot().catch((e) => {
  page('오픽', '<a class="btn" href="' + route + '">다시 열기</a>');
  note(
    e instanceof Error && e.message.startsWith('다른 탭')
      ? e.message
      : '저장된 연습 또는 문제은행을 열지 못했습니다. 로그인과 브라우저 저장소를 확인하세요.',
  );
});
