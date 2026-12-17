const root = document.documentElement;
const path = location.pathname.split('/').pop();
const params = new URLSearchParams(location.search);
const current = path === 'create-project.html' && params.has('return')
  ? params.get('return') + '.html' : path;
const nav = document.createElement('header');
nav.className = 'site-nav';
nav.innerHTML = `
  <a class="wordmark" href="index.html"><span aria-hidden="true"></span>SpeakUp</a>
  <nav aria-label="주 메뉴">
    <a href="create-project.html">일반 스피킹</a>
    <a href="toeic.html">토익스피킹</a>
    <a href="english.html?exam=opic">오픽</a>
    <a href="dashboard.html">내 기록</a>
  </nav>
  <button type="button" id="theme" data-theme-toggle></button>
  <a class="account" href="profile.html" aria-label="프로필 · 마이페이지" title="마이페이지">
    <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 016-6h4a6 6 0 016 6v2"/></svg>
  </a>`;
const active = current === 'profile.html' ? '.account' :
  current === 'toeic.html' || (current === 'english.html' && params.get('exam') !== 'opic') ? 'nav a:nth-child(2)' :
  current === 'english.html' ? 'nav a:nth-child(3)' :
  current === 'dashboard.html' || current === 'report.html' ? 'nav a:nth-child(4)' :
  current && current !== 'index.html' ? 'nav a:first-child' : '';
if (active) nav.querySelector(active)?.setAttribute('aria-current', 'page');
document.body.prepend(nav);
const theme = nav.querySelector('button')!;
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
