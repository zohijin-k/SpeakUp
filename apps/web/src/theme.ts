const root = document.documentElement;
const theme = document.querySelector<HTMLButtonElement>('#theme')!;
function updateLabel() {
  const label = root.dataset.theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환';
  theme.setAttribute('aria-label', label);
  theme.title = label;
}
updateLabel();
theme.onclick = () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  localStorage.setItem('speakup-theme', next);
  updateLabel();
};
