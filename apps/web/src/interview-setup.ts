// The two interview steps of the session wizard: who the learner applies to, and which questions to practise.
import { commonQuestions, readResume, sourceText, writeQuestions, type Interview, type InterviewQuestion } from './interview';

const LIMIT = 12;
type Item = InterviewQuestion & { on: boolean; touched?: boolean; keepSource?: boolean; original?: string; preset?: number; selectionEdited?: boolean };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function interviewSetup(setError: (message?: string) => void, busyChanged: () => void) {
  const company = $<HTMLInputElement>('company');
  const role = $<HTMLInputElement>('role');
  const resume = $<HTMLTextAreaElement>('resume');
  const posting = $<HTMLTextAreaElement>('posting');
  const pdf = $<HTMLInputElement>('resume-pdf');
  const pick = $<HTMLButtonElement>('resume-pick');
  const note = $('resume-note');
  const cancelPdf = $<HTMLButtonElement>('resume-cancel');
  let reading: AbortController | undefined;
  const list = $<HTMLOListElement>('question-list');
  const summary = $('question-note');
  const again = $<HTMLButtonElement>('question-again');
  const add = $<HTMLButtonElement>('question-add');
  let items: Item[] = [];
  let madeFor = '';
  let timed = false;
  let tailored = false;
  let round = 0;
  let running: AbortController | undefined;

  const mock = () => Number($<HTMLSelectElement>('mock-duration').value);
  const input = () => ({
    company: company.value.trim(),
    role: role.value.trim(),
    posting: posting.value.trim(),
    resume: resume.value.trim(),
  });

  pick.onclick = () => pdf.click();
  function setReader(controller?: AbortController) {
    reading?.abort();
    reading = controller;
    resume.readOnly = !!reading;
    cancelPdf.hidden = !reading;
    pick.textContent = reading ? 'PDF 교체' : 'PDF 올리기';
    busyChanged();
  }
  cancelPdf.onclick = () => {
    setReader();
    setError();
    note.textContent = '읽기를 취소했어요. 내용을 직접 입력해 주세요.';
    resume.focus();
  };
  pdf.onchange = async () => {
    const file = pdf.files?.[0];
    pdf.value = '';
    if (!file) return;
    if (resume.value.trim() && !confirm('적어 둔 내용을 PDF 내용으로 바꿀까요?')) return;
    setError();
    const request = new AbortController();
    setReader(request);
    note.textContent = 'PDF를 읽고 있어요.';
    try {
      const read = await readResume(file, request.signal);
      if (reading !== request) return;
      resume.value = read.text;
      note.textContent = read.trimmed
        ? '앞부분만 가져왔어요. 중요한 내용이 있는지 확인해 주세요.'
        : `${read.pages}쪽을 가져왔어요. 빠진 내용이 없는지 확인해 주세요.`;
    } catch (error) {
      if (reading !== request) return;
      note.textContent = '';
      setError((error as Error).message || 'PDF를 읽지 못했어요. 내용을 복사해 붙여넣어 주세요.');
    } finally {
      if (reading === request) setReader();
    }
  };

  function count() {
    const picked = items.filter((x) => x.on && x.question.trim()).length;
    $('question-count').textContent = `${picked}개 선택`;
    add.disabled = items.length >= LIMIT;
  }

  function draw(focus?: number) {
    list.replaceChildren(
      ...items.map((item, i) => {
        const row = document.createElement('li');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = item.on;
        box.setAttribute('aria-label', `질문 ${i + 1} 연습하기`);
        box.onchange = () => {
          item.selectionEdited = true;
          item.on = box.checked;
          count();
        };
        const text = document.createElement('textarea');
        text.value = item.question;
        text.rows = 1;
        text.maxLength = 300;
        text.setAttribute('aria-label', `질문 ${i + 1}`);
        text.placeholder = '연습할 질문을 적어 주세요.';
        const source = document.createElement('small');
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'link source-toggle';
        const showBasis = () => {
          const changed = item.question !== item.original;
          const linked = !changed || item.keepSource;
          source.textContent = linked ? sourceText(item) : '직접 수정한 질문 · 기존 근거를 해제했어요.';
          toggle.hidden = !changed;
          toggle.textContent = linked ? '근거 해제' : '기존 근거 유지';
        };
        toggle.onclick = () => {
          item.keepSource = !item.keepSource;
          showBasis();
        };
        text.oninput = () => {
          item.question = text.value;
          item.touched = true;
          item.keepSource = false;
          showBasis();
          item.on = box.checked = Boolean(text.value.trim());
          count();
        };
        row.append(box, text);
        if (item.source) {
          item.original ??= item.question;
          showBasis();
          row.append(source, toggle);
        }
        return row;
      }),
    );
    if (focus != null) list.querySelectorAll('textarea')[focus]?.focus();
    count();
  }

  add.onclick = () => {
    items.push({ question: '', source: '', basis: 'common', on: false, touched: true });
    draw(items.length - 1);
  };
  again.onclick = () => void write(true);

  function order(item: Item) {
    if (item.preset != null) return item.preset < 2 ? 0 : 3;
    return item.basis === 'posting' ? 1 : 2;
  }

  // True when the question step is ready. Typing the same thing again keeps the edited list.
  async function write(more = false): Promise<boolean> {
    const data = input();
    const key = JSON.stringify(data);
    const changedMode = timed !== Boolean(mock());
    const common = commonQuestions(data.company, data.role);
    if (mock()) {
      common[2].question = data.role + ' 직무에서 가장 중요한 역량은 무엇이고 어떻게 준비했나요?';
      common[3].question = '참여한 프로젝트나 활동에서 어려운 문제를 직접 해결했던 경험을 말씀해 주세요.';
    }
    const preset = (index: number): Item => ({ ...common[index], preset: index, on: true });
    // Timing is independent of the résumé. Keep edits, source choices and
    // selections, changing only untouched defaults when the mode changes.
    if (!more && key === madeFor) {
      if (changedMode) {
        timed = Boolean(mock());
        for (const row of items) {
          if (row.preset != null && !row.touched) row.question = common[row.preset].question;
        }
        if (tailored && timed) {
          for (const i of [4, 5]) {
            if (items.length < LIMIT && !items.some(x => x.preset === i)) items.push(preset(i));
          }
          items.sort((a, b) => order(a) - order(b));
        } else if (tailored) {
          items = items.filter(x => (x.preset ?? 0) < 4 || x.touched || x.selectionEdited);
        }
        draw();
      }
      return true;
    }
    round = more ? round + 1 : 0;
    const kept = more ? items.filter((x) => x.basis === 'common' || x.touched) : [];
    let made: InterviewQuestion[] = [];
    let message = '자주 나오는 질문이에요. 이력서나 공고를 넣으면 맞춤 질문도 만들어 드려요.';
    const mine = new AbortController();
    if (data.resume || data.posting) {
      running = mine;
      again.disabled = true;
      if (more) list.inert = add.disabled = true;
      summary.textContent = '새 질문을 만들고 있어요.';
      try {
        const result = await writeQuestions({ ...data, round }, mine.signal);
        made = result.questions;
        const about = (result.focus ?? []).map((name) => name.split(' · ')[0]).join(', ');
        message = about
          ? `지원 직무와 가까운 순서로 ${about}에 대해 물어요. 어색한 질문은 고치거나 빼 주세요.`
          : !made.length ? '활용할 문장을 찾지 못해 공통 질문을 준비했어요. 업무나 경험을 구체적으로 적어 보세요.'
          : made.every(q => q.basis === 'posting') ? '공고에 나온 요건을 바탕으로 질문을 준비했어요.'
          : 'AI가 만든 질문이에요. 어색한 질문은 고치거나 빼 주세요.';
      } catch (error) {
        if (mine.signal.aborted) return false;
        if (more) {
          summary.textContent = '새 질문을 만들지 못했어요. 지금 질문은 그대로 있어요.';
          return true;
        }
        message =
          (error as { status?: number }).status === 504
            ? 'AI 응답이 늦어 자주 나오는 질문만 준비했어요. 잠시 뒤 다시 만들어 보세요.'
            : '맞춤 질문을 만들지 못해 자주 나오는 질문만 준비했어요. 다시 만들어 보세요.';
      } finally {
        again.disabled = false;
        list.inert = false;
        count();
        if (running === mine) running = undefined;
      }
    }
    timed = Boolean(mock());
    tailored = made.length > 0;
    const defaults = !tailored ? [0, 1, 2, 3, 4, 5] : timed ? [0, 1, 4, 5] : [0, 1];
    const base = more ? kept : defaults.map(preset);
    const fresh = made.filter(x => !base.some(b => b.question === x.question)).map(x => ({ ...x, on: true }));
    items = [...base, ...fresh].slice(0, LIMIT);
    if (timed) items.sort((a, b) => order(a) - order(b));
    madeFor = key;
    again.hidden = !data.resume && (!data.posting || made.length > 0);
    summary.textContent = message;
    draw();
    return true;
  }

  return {
    reading: () => !!reading,
    ready() {
      if (reading) {
        setError('PDF를 다 읽은 뒤 내용을 확인해 주세요.');
        return false;
      }
      if (role.value.trim()) return true;
      setError('지원하는 직무를 입력하세요.');
      role.focus();
      return false;
    },
    writes: () => Boolean(resume.value.trim() || posting.value.trim()) && JSON.stringify(input()) !== madeFor,
    mock,
    write: () => write(),
    stop: () => running?.abort(),
    title: () => 'AI 면접',
    chosen(): Interview | undefined {
      const questions = items
        .filter((x) => x.on && x.question.trim())
        .map(({ question, source, basis, original, keepSource, match }) =>
          source && question !== original && !keepSource
            ? { question: question.trim(), source: '', basis: 'common' as const }
            : { question: question.trim(), source, basis, ...(match && { match }) });
      if (running) {
        setError('질문을 만드는 중이에요. 잠시 기다려 주세요.');
        return;
      }
      if (!questions.length) {
        setError('연습할 질문을 하나 이상 선택하세요.');
        return;
      }
      const { company: place, role: job } = input();
      return { company: place, role: job, questions };
    },
  };
}
