import { getActiveUser } from './app-api';

// A guest can pick a destination without first rendering a protected workspace.
const targets = new Map([
  ['create-project.html', ''],
  ['create-project.html?type=interview', '?type=interview'],
  ['create-project.html?type=presentation', '?type=presentation'],
  ['create-project.html?type=free', '?type=free'],
  ['toeic.html', '?return=toeic'],
  ['english.html?exam=opic', '?return=english&exam=opic'],
  ['dashboard.html', '?return=dashboard'],
  ['profile.html', '?return=profile'],
]);

export function bindGuestNavigation(refreshLogin?: () => void) {
  if (getActiveUser()) return;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.site-nav a, .guide a, .home a')) {
    const query = targets.get(link.getAttribute('href') ?? '');
    if (query === undefined) continue;
    link.addEventListener('click', event => {
      if (getActiveUser() || event.defaultPrevented || event.button !== 0 ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      const url = 'create-project.html' + query;
      if (!refreshLogin) return location.assign(url);
      history.replaceState(history.state, '', url);
      document.querySelector('.site-nav [aria-current]')?.removeAttribute('aria-current');
      link.setAttribute('aria-current', 'page');
      refreshLogin();
    });
  }
}
