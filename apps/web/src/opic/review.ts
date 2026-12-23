import { guidance } from '../review-guidance';
import { comparison, practiceCue } from './coaching';
import { getActiveUser } from '../app-api';
import { audio, grade, task, save, route, repeatUrl, reviewUrl, type Run, type Answer } from './store';
import { btn, byId, esc, note, page, player, primary, root } from './ui';
import { editHtml, listen, marked, regions, wordTable } from '../transcript';
import type { Question } from './plan';

export async function review(run: Run, runs: Run[], bank: Question[], index: number) {
  const answer = run.answers[index],
    q = run.questions[index];
  if (!answer || !run.end) throw Error('복습할 답변이 없습니다.');
  history.replaceState(null, '', reviewUrl(run, index));
  const result = answer.result,
    checked = answer.confirmed,
    report = checked?.task ?? result?.task;
  const check = result && !checked ? guidance(result) : '';
  const first = report?.grammar[0];
  const missing = q.expected_communicative_tasks.filter((name) => !report?.evidence[name]);
  const clip = await audio(answer.id);
  const previous = runs
    .flatMap((r) =>
      r.end
        ? r.answers.filter(
            (a, i) =>
              a.created < answer.created &&
              r.questions[i].question_id === q.question_id &&
              r.questions[i].version === q.version &&
              !a.skipped,
          )
        : [],
    )
    .sort((a, b) => b.created - a.created)[0];
  const cue = practiceCue(q, answer);
  const seen = new Set(runs.flatMap((r) => r.questions.map((item) => item.question_id)));
  const similar = bank
    .filter((o) => o.question_type === q.question_type && o.question_id !== q.question_id)
    .sort(
      (a, b) =>
        Number(seen.has(a.question_id)) - Number(seen.has(b.question_id)) ||
        Math.abs(a.difficulty - q.difficulty) - Math.abs(b.difficulty - q.difficulty),
    )[0];
  const again = () => review(run, runs, bank, index);
  async function patch(a: Answer, change: Partial<Answer>) {
    await save(run, {
      answers: run.answers.map((item) => (item.id === a.id ? { ...item, ...change } : item)),
    });
  }
  async function analyze(batch: Answer[], text?: string) {
    document.body.dataset.state = 'analyzing';
    page(
      '답변 분석',
      '<div><h2 id="progress">저장된 답변을 확인하고 있어요</h2><p>분석 중에 나가도 녹음은 보관됩니다.</p></div>',
      '<a class="link" href="' + route + '&records">기록으로</a>',
    );
    for (const [n, a] of batch.entries()) {
      const i = run.answers.findIndex((x) => x.id === a.id);
      byId('progress').textContent =
        '영어 분석 중 · ' + (n + 1) + ' / ' + batch.length + ' · 문항 ' + (i + 1);
      const data = new FormData();
      data.set('owner', getActiveUser()!.id);
      data.set('question', run.questions[i].question_id);
      if (text) data.set('text', text);
      else {
        const blob = await audio(a.id);
        if (!blob) continue;
        data.set('audio', blob, 'answer.webm');
      }
      let update: Partial<Answer>;
      try {
        const response = await fetch(text ? '/api/opic/review' : '/api/english', {
          method: 'POST',
          body: data,
        });
        if (!response.ok) throw Error();
        const json = await response.json();
        if (text) {
          const revised = task.parse(json);
          if (revised.status === 'failed') throw Error();
          update = { confirmed: { text, task: revised }, failed: false };
        } else {
          const next = grade.parse(json);
          if (a.result && next.task.status === 'failed') throw Error();
          update = { original: a.original ?? a.result, result: next, failed: false };
        }
      } catch {
        if (text) {
          await again();
          (byId('transcript') as HTMLTextAreaElement).value = text;
          return note('전사 검토에 실패했어요. 기존 분석을 유지했습니다.');
        }
        update = { failed: true };
      }
      try {
        await patch(a, update);
      } catch {
        await again();
        return note('저장 실패 · 기록을 다시 열고 시도해 주세요.');
      }
    }
    await again();
  }
  const pending = run.answers.filter(
    (a) => !a.skipped && (!a.result || (a.result.task.status === 'failed' && !a.confirmed)),
  );
  const proof = report
    ? q.expected_communicative_tasks
        .map(
          (k) =>
            '<div><strong>' +
            esc(k) +
            '</strong>' +
            (report.evidence[k]
              ? '<blockquote lang="en">' + esc(report.evidence[k]) + '</blockquote>'
              : '<p>판단 보류 · 녹음에서 직접 확인해 보세요.</p>') +
            '</div>',
        )
        .join('')
    : '';
  function measures(a: Answer) {
    const r = a.result;
    return (
      (a.elapsed / 1000).toFixed(1) +
      '초' +
      (r
        ? ' · ' +
          r.words.length +
          '개 전사 단어 · ' +
          (r.wpm ?? '—') +
          ' WPM · 필러 후보 ' +
          (r.fillers?.length ?? 0) +
          '회 · 저음량 구간 ' +
          r.metrics.quiet.length +
          '회'
        : '')
    );
  }
  const stamp = (a: Answer) =>
    new Date(a.created).toLocaleString('ko-KR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  const earlier = previous && (await audio(previous.id));
  const side = (name: string, a: Answer, id: string, has: boolean) =>
    '<section><h3>' +
    name +
    '</h3><small>' +
    stamp(a) +
    '</small>' +
    (has ? '<audio controls preload="metadata" id="' + id + '"></audio>' : '') +
    '<p class="spoken" lang="en">' +
    esc(a.confirmed?.text ?? a.result?.text ?? '전사 없음') +
    '</p><small>' +
    (a.confirmed ? '확인한 전사 · ' : a.result ? '자동 전사 · ' : '') +
    measures(a) +
    '</small></section>';
  const compare = previous
    ? '<div class="line"><h2>같은 질문의 두 답변</h2><div class="pair">' +
      side('이전 답변', previous, 'earlier', !!earlier) +
      side('이번 답변', answer, '', false) +
      '</div><p class="change">' +
      esc(comparison(previous, answer)) +
      '</p><p class="hint">발화량과 속도만으로 전달력의 변화를 판단할 수 없어요. 같은 과제를 어떻게 표현했는지 비교하세요.</p></div>'
    : '';

  // One headline: what to verify or fix first. Without evidence it says so instead of giving advice.
  const marks = result && !checked ? regions(result) : [];
  let title = '',
    body = '',
    shown = undefined as typeof first;
  if (check) {
    title = '전사부터 확인하세요';
    body = marks.length
      ? (result?.review?.state === 'repeated'
          ? '다시 인식해도 같은 전사였지만 과제 근거를 찾지 못했습니다. '
          : '') + '표시한 단어를 녹음과 비교해 전사를 확정하면 답변 전체를 다시 검토합니다.'
      : check;
  } else if (report?.status === 'failed' || answer.failed) {
    title = '분석을 마치지 못했습니다';
    body = '녹음은 보관되어 있습니다. 저장된 답변으로 다시 분석해 보세요.';
  } else if (first) {
    title = checked ? '문법 · 먼저 고칠 곳' : '문법 후보 · 먼저 볼 곳';
    shown = first;
  } else if (report?.clarity) {
    title = '의미가 모호할 수 있는 표현';
    body = '“' + report.clarity.source + '” · ' + report.clarity.reason;
  } else if (report && missing.length) {
    title = '답변에서 찾지 못한 내용';
    body = missing.join(' · ') + '\n인용이 없어도 누락으로 단정하지 않습니다. 녹음에서 직접 확인해 보세요.';
  } else if (report) {
    title = '고칠 점을 찾지 못했습니다';
    body = '두 과제의 근거를 찾았습니다. 검사한 문법 규칙 기준이며 발음은 평가하지 않습니다.';
  }
  const more = report?.grammar.filter((e) => e !== shown) ?? [];
  const fixes = report
    ? (more.length
        ? '<h2>' +
          (checked ? '문법 수정' : '문법 후보 <small>전사 확인 전</small>') +
          '</h2>' +
          more.map(editHtml).join('')
        : '') +
      (report.clarity && !title.startsWith('의미')
        ? '<h2>의미 확인</h2><p>“' + esc(report.clarity.source) + '” · ' + esc(report.clarity.reason) + '</p>'
        : '') +
      (report.style.length
        ? '<h2>선택 표현 <small>고치지 않아도 됩니다</small></h2>' + report.style.map(editHtml).join('')
        : '')
    : '';
  const state = result
    ? result.task.silent
      ? ' · 무응답 감지'
      : result.text
        ? ''
        : ' · 인식 보류'
    : '';
  const editor = result
    ? '<details class="editor"' +
      (check ? ' open' : '') +
      '><summary>전사 확인·수정</summary><p class="hint">녹음을 듣고 실제로 말한 내용만 입력하세요. 자동 전사와 녹음은 그대로 보관합니다.</p>' +
      '<textarea aria-label="영어 전사" id="transcript" maxlength="60000" lang="en">' +
      esc(checked?.text ?? result.text) +
      '</textarea><div class="bar">' +
      primary('전사 확인 후 검토', () => {
        const t = (byId('transcript') as HTMLTextAreaElement).value.trim();
        return /[a-z]/i.test(t) ? analyze([answer], t) : note('녹음을 확인하고 영어 전사를 입력해 주세요.');
      }) +
      '</div></details>'
    : '';
  const flow = result
    ? '<div class="review-flow"><section class="said"><h2>내 답변 <small>' +
      (checked ? '확인한 전사' : '자동 전사') +
      state +
      '</small></h2><p class="spoken" lang="en">' +
      (checked ? esc(checked.text) : result.text ? marked(result) : '인식된 발화 없음') +
      '</p>' +
      (marks.length
        ? '<p class="hint">밑줄 친 ' +
          marks.length +
          '곳은 인식이 불확실합니다. 누르면 그 부분의 녹음을 들을 수 있어요.</p>'
        : '') +
      (check ? '' : editor) +
      '</section>' +
      (title
        ? '<section class="focus"><span class="kicker">핵심 피드백</span><h2>' +
          esc(title) +
          '</h2>' +
          (body ? '<p>' + esc(body) + '</p>' : '') +
          (shown ? editHtml(shown) : '') +
          (check ? editor : '') +
          '</section>'
        : '') +
      (fixes ? '<section class="fix">' + fixes + '</section>' : '') +
      '</div>'
    : '';
  const retryLabel = answer.skipped ? '다시 답해 보기' : '같은 문항 다시 연습';
  page(
    '오픽 복습',
    (run.answers.length > 1
      ? '<div><div class="bar picker">' +
        run.answers
          .map((a, i) =>
            btn(
              i + 1 + (a.reviewed ? ' ✓' : a.skipped ? ' —' : a.failed ? ' !' : a.result ? ' •' : ''),
              () => review(run, runs, bank, i),
              i === index ? 'btn btn-primary' : 'btn',
            ),
          )
          .join('') +
        '</div><p class="hint">' +
        esc(run.end) +
        ' · ' +
        run.answers.length +
        '문항 저장 · 분석 • / 복습 ✓ / 건너뜀 — / 실패 !</p></div>'
      : '') +
      '<div><span class="kicker">' +
      (run.answers.length > 1 ? index + 1 + ' · ' : '') +
      esc(q.topic) +
      ' · ' +
      esc(q.label) +
      '</span><h2 lang="en">' +
      esc(q.prompt) +
      '</h2>' +
      (answer.interrupted ? '<p>중단 전 보존한 녹음입니다. 마지막 부분이 잘렸을 수 있어요.</p>' : '') +
      (clip ? '<audio controls preload="metadata" id="answer"></audio>' : '<p>무응답 · 녹음 없음</p>') +
      (!result && clip && !answer.failed ? '<p>아직 분석하지 않은 답변입니다. 녹음은 보관되어 있습니다.</p>' : '') +
      (answer.failed && !result ? '<p>분석 일부 또는 전체 실패 · 저장된 답변으로 재시도하세요.</p>' : '') +
      '</div>' +
      flow +
      (report
        ? '<div class="line"><h2>다음에 말해 볼 내용</h2><p>' +
          esc(q.evaluation_guidelines) +
          '</p>' +
          (cue.cue ? '<p>내 답변에서 출발하기</p><blockquote lang="en">' + esc(cue.cue) + '</blockquote>' : '') +
          '<strong>‘' +
          esc(cue.focus) +
          '’에 관해 무엇을 말할 수 있을까요?</strong><p>' +
          esc(cue.action) +
          '</p>' +
          (cue.phrase
            ? '<details><summary>말문을 열 때 쓸 수 있는 표현</summary><blockquote lang="en">' +
              esc(cue.phrase) +
              '</blockquote><p>상황에 어울린다면 빈 부분에 내 생각을 넣어 보세요.</p></details>'
            : '') +
          '</div>'
        : '') +
      compare +
      (report
        ? '<details class="line"><summary>분석 근거 · 과제별 인용</summary><p>원문에서 찾은 문장입니다. 의미가 맞는지 직접 확인하세요. 인용이 없어도 과제 누락으로 단정하지 않습니다.</p>' +
          proof +
          '<p>' +
          Object.entries(report.signals)
            .map(([k, v]) => esc(k) + ' “' + esc(v) + '”')
            .join(' · ') +
          '</p></details>'
        : '') +
      (result
        ? '<details class="line"><summary>원래 전사와 음성 측정 · ' +
          measures(answer) +
          '</summary><p lang="en">' +
          esc(result.text) +
          '</p><p>자동 전사 단어 신뢰도 평균 ' +
          (result.confidence ?? '—') +
          ' · 불확실한 단어 ' +
          esc(result.uncertain.join(', ') || '표시 없음') +
          '</p>' +
          (answer.original ? '<p>최초 자동 전사 · ' + esc(answer.original.text) + '</p>' : '') +
          '<p>단어 사이 멈춤(초) ' +
          esc(result.gaps?.map((r) => r.join('–')).join(', ') || '확인된 구간 없음') +
          '</p><p>저음량 구간(초) ' +
          esc(result.metrics.quiet.map((r) => r.join('–')).join(', ') || '없음') +
          ' · 필러 후보 ' +
          esc(result.fillers?.join(', ') || '없음') +
          '</p>' +
          wordTable(result) +
          (clip ? '<div class="bar">' + btn('음성 다시 분석', () => analyze([answer])) + '</div>' : '') +
          '</details>'
        : ''),
    '<a class="link" href="' + route + '&records">기록 및 복습</a>',
    false,
    (answer.reviewed
      ? '<span class="done">복습 완료 ✓</span>'
      : btn('복습 완료', async () => {
          await patch(answer, { reviewed: true });
          await again();
        })) +
      (similar
        ? '<a class="btn" href="' +
          route +
          '&practice=' +
          encodeURIComponent(similar.question_id) +
          '">' +
          (seen.has(similar.question_id) ? '비슷한 문항 다시 연습' : '비슷한 새 문항') +
          '</a>'
        : '') +
      (pending.length
        ? '<a class="btn" href="' +
          repeatUrl(q) +
          '">' +
          retryLabel +
          '</a>' +
          primary('저장 답변 분석 · ' + pending.length, () => analyze(pending))
        : '<a class="btn btn-primary" href="' + repeatUrl(q) + '">' + retryLabel + '</a>'),
  );
  void player(clip);
  void player(earlier || undefined, 'earlier');
  listen(root.querySelector<HTMLElement>('.body')!, () => byId('answer') as HTMLAudioElement | null);
  document.body.dataset.state = 'review';
}
