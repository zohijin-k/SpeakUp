import { guidance } from '../review-guidance';
import { comparison, practiceCue } from './coaching';
import { getActiveUser } from '../app-api';
import { audio, grade, task, save, route, repeatUrl, reviewUrl, type Run, type Answer } from './store';
import { btn, byId, esc, note, page, player, primary } from './ui';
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
  const edit = report?.grammar[0];
  const missing = q.expected_communicative_tasks.find((name) => !report?.evidence[name]);
  const priority =
    check ||
    (edit
      ? edit.source + ' → ' + edit.replacement + ' · ' + edit.reason
      : report?.clarity
        ? '의미 확인 · “' + report.clarity.source + '” · ' + report.clarity.reason
        : missing
          ? '먼저 확인할 내용 · ' + missing
          : '두 과제의 근거를 찾았습니다. 같은 내용을 다른 말로 전해 보세요.');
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
  const edits = (items: NonNullable<typeof report>['grammar']) =>
    items
      .map(
        (e) =>
          '<blockquote>' +
          esc(e.sentence) +
          '</blockquote><strong>' +
          esc(e.source) +
          ' → ' +
          esc(e.replacement) +
          '</strong><p>' +
          esc(e.reason) +
          '</p>',
      )
      .join('');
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
          '회 · 무음 ' +
          r.metrics.quiet.length +
          '회'
        : '')
    );
  }
  const compare = previous
    ? '<div class="line"><h2>같은 질문의 두 답변</h2><strong>이전 · ' +
      measures(previous) +
      '</strong><blockquote>' +
      esc(previous.confirmed?.text ?? previous.result?.text ?? '전사 없음') +
      '</blockquote><strong>이번 · ' +
      measures(answer) +
      '</strong><blockquote>' +
      esc(checked?.text ?? result?.text ?? '전사 없음') +
      '</blockquote><p>' +
      esc(comparison(previous, answer)) +
      '</p><p>발화량과 속도만으로 전달력의 변화를 판단할 수 없어요. 같은 과제를 어떻게 표현했는지 비교하세요.</p></div>'
    : '';
  page(
    '오픽 복습',
    `
 <div><div class="bar">${run.answers.map((a, i) => btn(i + 1 + (a.reviewed ? ' ✓' : a.skipped ? ' —' : a.failed ? ' !' : a.result ? ' •' : ''), () => review(run, runs, bank, i), i === index ? 'btn btn-primary' : 'btn')).join('')}</div>
 <p>${esc(run.end)} · ${run.answers.length}문항 저장 · 분석 • / 복습 ✓ / 건너뜀 — / 실패 !</p>
 <span class="kicker">${index + 1} · ${esc(q.topic)} · ${esc(q.label)}</span><h2 lang="en">${esc(q.prompt)}</h2>
 ${answer.interrupted ? '<p>중단 전 보존한 녹음입니다. 마지막 부분이 잘렸을 수 있어요.</p>' : ''}
 ${clip ? '<audio controls id="answer"></audio>' : '<p>무응답 · 녹음 없음</p>'}
 ${answer.failed || report?.status === 'failed' ? '<p>분석 일부 또는 전체 실패 · 저장된 답변으로 재시도하세요.</p>' : ''}
 <div class="bar">${pending.length ? primary('저장 답변 분석 · ' + pending.length, () => analyze(pending)) : ''}
 ${clip && result ? btn('음성 다시 분석', () => analyze([answer])) : ''}</div></div>
 ${
   result
     ? `<div class="line"><h2>${checked ? '확인한 전사' : '자동 전사'} · ${result.task.silent ? '무응답 감지' : result.text ? '영어' : '인식 보류'}</h2>
 <p>${esc(priority)}</p>
 <textarea aria-label="영어 전사" id="transcript" maxlength="60000" lang="en">${esc(checked?.text ?? result.text)}</textarea>
 <div class="bar">${primary('전사 확인 후 검토', () => {
   const t = (byId('transcript') as HTMLTextAreaElement).value.trim();
   return /[a-z]/i.test(t) ? analyze([answer], t) : note('녹음을 확인하고 영어 전사를 입력해 주세요.');
 })}</div>
 <details><summary>원래 전사와 음성 측정 · ${measures(answer)}</summary><p>${esc(result.text)}</p>
 <p>자동 전사 단어 신뢰도 평균 ${result.confidence ?? '—'} · 불확실한 단어 ${esc(result.uncertain.join(', ') || '표시 없음')}</p>
 ${answer.original ? '<p>최초 자동 전사 · ' + esc(answer.original.text) + '</p>' : ''}
 <p>단어 사이 멈춤(초) ${esc(result.gaps?.map((r) => r.join('–')).join(', ') || '확인된 구간 없음')}</p>
 <p>무음 구간(초) ${esc(result.metrics.quiet.map((r) => r.join('–')).join(', ') || '없음')} · 필러 후보 ${esc(result.fillers?.join(', ') || '없음')}</p>
 <p>${result.words.map((w) => esc(w.word) + ' [' + w.start + '–' + w.end + 's · ' + (w.prob?.toFixed(2) ?? '—') + ']').join(' ')}</p></details></div>`
     : ''
 }
 ${
   report
     ? `<div class="line"><h2>과제별 근거 후보</h2><p>원문에서 찾은 문장입니다. 의미가 맞는지 직접 확인하세요. 인용이 없어도 과제 누락으로 단정하지 않습니다.</p>${proof}
 <p>${Object.entries(report.signals)
   .map(([k, v]) => esc(k) + ' “' + esc(v) + '”')
   .join(' · ')}</p>
 <h2>${checked ? '문법 수정' : '문법 후보 · 전사 확인 전'}</h2>${edits(report.grammar) || '<p>확인된 수정 항목이 없어요.</p>'}
 ${report.clarity ? '<h2>의미 확인</h2><p>“' + esc(report.clarity.source) + '” · ' + esc(report.clarity.reason) + '</p>' : ''}
 <h2>선택 표현</h2>${edits(report.style) || '<p>원래 표현을 유지해 보세요.</p>'}</div>`
     : ''
 }
 <div class="line"><h2>더 생각해 볼 내용</h2><p>${esc(q.evaluation_guidelines)}</p>
 ${cue.cue ? '<p>내 답변에서 출발하기</p><blockquote lang="en">' + esc(cue.cue) + '</blockquote>' : ''}
 <strong>‘${esc(cue.focus)}’에 관해 무엇을 말할 수 있을까요?</strong><p>${esc(cue.action)}</p>
 ${cue.phrase ? '<details><summary>말문을 열 때 쓸 수 있는 표현</summary><blockquote lang="en">' + esc(cue.phrase) + '</blockquote><p>상황에 어울린다면 빈 부분에 내 생각을 넣어 보세요.</p></details>' : ''}</div>
 ${compare}
 <div class="line"><div class="bar">${
   answer.reviewed
     ? '복습 완료'
     : btn('복습 완료', async () => {
         await patch(answer, { reviewed: true });
         await again();
       })
 }
 <a class="btn btn-primary" href="${repeatUrl(q)}">같은 문항 다시 연습</a>
 ${similar ? '<a class="btn" href="' + route + '&practice=' + encodeURIComponent(similar.question_id) + '">' + (seen.has(similar.question_id) ? '비슷한 문항 다시 연습' : '비슷한 새 문항') + '</a>' : ''}</div></div>`,
    '<a class="link" href="' + route + '&records">기록 및 복습</a>',
  );
  player(clip);
  document.body.dataset.state = 'review';
}
