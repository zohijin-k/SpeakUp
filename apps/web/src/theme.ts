const theme = document.querySelector<HTMLButtonElement>('#theme, [data-theme-toggle]')!;
const root = document.documentElement;

function updateLabel() {
  theme.setAttribute('aria-label', root.dataset.theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
}

updateLabel();
theme.onclick = () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  localStorage.setItem('speakup-theme', next);
  updateLabel();
};
