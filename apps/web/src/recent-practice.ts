import { historyList } from './drills';
import { getCompletedSessions } from './session-store';
import { list as toeicRuns } from './toeic/store';

interface Entry {
  created: number;
  category: string;
  title: string;
  href: string;
}

async function general(): Promise<Entry[]> {
  return getCompletedSessions().slice(0, 3).map(session => ({
    created: Date.parse(session.createdAt),
    category: '일반 스피킹',
    title: session.project,
    href: 'report.html?session=' + encodeURIComponent(session.attempt ?? session.sessionId),
  }));
}

async function english(): Promise<Entry[]> {
  const attempts = await historyList();
  return attempts.map(({created, exam, id, title}) => ({
    created,
    category: exam === 'opic' ? '오픽' : '토익스피킹',
    title: title.replace(/^(오픽|토익스피킹) · /, ''),
    href: 'english.html?' + new URLSearchParams({exam, id}),
  }));
}

async function toeic(): Promise<Entry[]> {
  const runs = await toeicRuns();
  return runs.filter(run => run.takes.length).slice(0, 3).map(run => {
    const item = /^s(\d+)q(\d+)$/.exec(run.takes[0].question);
    const drill = item ? '집중 연습 · ' + item[1] + '회 ' + item[2] + '번' : '집중 연습';
    const mock = '모의고사 · ' + run.takes.length + '/' + run.questions.length + '문항';
    return {
      created: run.created,
      category: '토익스피킹',
      title: run.mode === 'mock' ? mock : drill,
      href: 'toeic.html#run=' + encodeURIComponent(run.id),
    };
  });
}

export async function renderRecent(container: HTMLElement) {
  const sources = await Promise.allSettled([general(), english(), toeic()]);
  const rows = sources.flatMap(source => source.status === 'fulfilled' ? source.value : [])
    .filter(row => Number.isFinite(row.created))
    .sort((a, b) => b.created - a.created)
    .slice(0, 3);
  const format = new Intl.DateTimeFormat('ko-KR', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  container.replaceChildren();
  for (const row of rows) {
    const link = document.createElement('a');
    link.href = row.href;
    const category = document.createElement('span');
    category.textContent = row.category;
    const title = document.createElement('strong');
    title.textContent = row.title;
    const time = document.createElement('time');
    time.dateTime = new Date(row.created).toISOString();
    time.textContent = format.format(row.created);
    link.append(category, title, time);
    container.append(link);
  }
  if (sources.some(source => source.status === 'rejected')) {
    const note = document.createElement('p');
    note.textContent = rows.length ? '일부 기록을 불러오지 못했습니다.' : '최근 기록을 불러오지 못했습니다.';
    container.append(note);
  } else if (!rows.length) {
    container.textContent = '저장한 연습이 생기면 여기에 최근 기록 3개가 표시됩니다.';
  }
}
