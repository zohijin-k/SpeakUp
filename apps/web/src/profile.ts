import { clearActiveUser, getActiveUser, scoped } from './app-api';
import { getCompletedSessions, sessionMedia } from './session-store';
import { historyList } from './drills';

const el = (id: string) => document.getElementById(id)!;
const user = getActiveUser()!;
el('name').textContent = user.display_name;
el('profile-user').textContent = user.display_name;

el('email').textContent = user.email;
el('logout-btn').onclick = () => {
  if (!confirm('로그아웃할까요? 저장된 학습 기록은 유지됩니다.')) return;
  void clearActiveUser().catch(() => {
    el('logout-error').textContent = '로그아웃하지 못했습니다. 연결을 확인하세요.';
  });
};
const fields = ['exam', 'grade', 'goal', 'exam-date', 'mode'].map(
  (id) => el(id) as HTMLInputElement | HTMLSelectElement,
);
el('policy-info').onclick = () => document.querySelector('dialog')!.showModal();
const sections = el('study-tabs').querySelectorAll('button');
sections.forEach(
  (button, i) =>
    (button.onclick = () => {
      sections.forEach((tab) => tab.setAttribute('aria-pressed', String(button === tab)));
      el('study').classList.toggle('environment', i === 1);
    }),
);
const voice = el('voice') as HTMLInputElement;
const form = document.querySelector('form')!;
for (const input of fields) input.value = localStorage.getItem(scoped('speakup-' + input.id)) || '';
voice.checked = localStorage.getItem(scoped('speakup-agent-voice')) === 'true';
form.oninput = () => {
  el('saved').textContent = '';
};
form.onsubmit = (event) => {
  event.preventDefault();
  try {
    for (const input of fields) localStorage.setItem(scoped('speakup-' + input.id), input.value.trim());
    localStorage.setItem(scoped('speakup-agent-voice'), String(voice.checked));
    el('saved').textContent = '저장했습니다.';
  } catch {
    el('saved').textContent = '브라우저 저장 공간을 확인하세요.';
  }
};

const hidePreview = el('hide-preview') as HTMLInputElement;
const privacyKey = scoped('speakup-hide-preview');
hidePreview.checked = localStorage.getItem(privacyKey) === 'true';
hidePreview.onchange = () => {
  try {
    localStorage.setItem(privacyKey, String(hidePreview.checked));
    el('privacy-status').textContent = '이 브라우저에 저장했습니다. 상세 복습은 계속 이용할 수 있어요.';
  } catch {
    hidePreview.checked = !hidePreview.checked;
    el('privacy-status').textContent = '저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.';
  }
};
let loaded = false;
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-panel]');
for (const button of buttons)
  button.onclick = () => {
    for (const b of buttons) {
      b.setAttribute('aria-pressed', String(b === button));
      el(b.dataset.panel!).hidden = b !== button;
    }
    form.hidden = el('study').hidden;
    if (!loaded && button.dataset.panel === 'media') void files();
  };

// Avoid edits being overwritten while the account and its saved preferences load.
el('study').hidden = false;

document.querySelector<HTMLElement>('.profile')!.inert = false;

async function files() {
  const status = el('media-status');
  loaded = true;
  status.textContent = '저장된 파일을 확인하고 있습니다.';
  const rows: { date: number; label: string; get: () => Promise<Blob | undefined> }[] = [];
  try {
    const { list, audio } = await import('./toeic/store');
    for (const run of await list())
      for (const take of run.takes) {
        rows.push({
          date: run.created,
          label: '토익스피킹 · ' + take.question.replace(/^s(\d+)q(\d+)$/, '$1회 $2번'),
          get: () => audio(take.id),
        });
      }
    const opic = await import('./opic/store');
    for (const run of await opic.list())
      run.answers.forEach((a, i) => {
        if (!a.skipped)
          rows.push({
            date: a.created,
            label: '오픽 · ' + run.questions[i].topic + ' · ' + (i + 1) + '번',
            get: () => opic.audio(a.id),
          });
      });
    for (const item of await historyList()) {
      rows.push({ date: item.created, label: item.title, get: async () => item.audio });
    }
    for (const session of getCompletedSessions()) {
      if (session.mediaId)
        rows.push({
          date: Date.parse(session.createdAt),
          label: session.project,
          get: async () => (await sessionMedia(session, 'replay'))?.blob,
        });
    }
    status.textContent = rows.length ? '' : '저장된 미디어가 없습니다.';
    for (const { label, date, get } of rows.sort((a, b) => b.date - a.date)) {
      const row = document.createElement('div');
      const title = document.createElement('span');
      title.textContent = label + ' · ' + new Date(date).toLocaleString('ko-KR');
      const save = document.createElement('button');
      save.className = 'btn';
      save.textContent = '다운로드';
      save.onclick = async () => {
        const blob = await get().catch(() => undefined);
        if (!blob) {
          save.textContent = '파일 없음';
          return;
        }
        if (getActiveUser()?.id !== user.id) return;
        const link = document.createElement('a');
        const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('wav') ? 'wav' : 'webm';
        link.download =
          'SpeakUp-' + date + '-' + label.replace(/[^가-힣a-z0-9_-]/gi, '_').slice(0, 48) + '.' + ext;
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      };
      row.append(title, save);
      el('files').append(row);
    }
  } catch {
    loaded = false;
    status.textContent = '저장된 미디어를 불러오지 못했습니다.';
  }
}
