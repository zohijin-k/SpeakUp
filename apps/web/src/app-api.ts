const ACTIVE_USER_KEY = 'speakup-active-user';

export interface SpeakupUser {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface SpeakupSession {
  id: string;
  user_id: string;
  title: string;
  scenario: string;
  situation: string;
  focus_goals: string[];
  source: string;
  status: string;
  last_report: unknown;
  interview?: import('./interview').Interview | null;
  created_at: string;
  updated_at: string;
}

export interface AgentMessage {
  id: string;
  session_id: string;
  role: 'agent' | 'user' | 'system';
  content: string;
  t: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || payload.error || `HTTP ${response.status}`);
  }
  return payload as T;
}

// Never choose a workspace from client-controlled profile data.
// Only 401 means signed out. Anything else is a server or database that cannot answer right now.
let down = false;
let current = await fetch('/api/auth/me')
  .then(async (r) => {
    if (r.ok) {
      const { user } = await r.json() as { user: SpeakupUser };
      if (typeof user?.id === 'string' && user.id) return user;
    }
    down = r.status !== 401;
    return null;
  })
  .catch(() => ((down = true), null));

// Draft transcripts survive a reload in this tab, but never an account change.
const draftPrefix = 'speakup-answer-draft:';
const accountDraftPrefix = (userId: string) => draftPrefix + ':' + userId + ':';
export function transcriptPrefix(sessionId: string) {
  if (!current) throw new Error('로그인이 필요합니다.');
  return accountDraftPrefix(current.id) + encodeURIComponent(sessionId) + ':';
}
function removeDrafts(matches: (key: string) => boolean) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(draftPrefix) && matches(key)) sessionStorage.removeItem(key);
    }
  } catch { /* Tab storage can be disabled. */ }
}
export function clearDrafts(prefix = draftPrefix) {
  removeDrafts(key => key.startsWith(prefix));
}
function keepAccountDrafts(user: SpeakupUser) {
  const prefix = accountDraftPrefix(user.id);
  removeDrafts(key => {
    if (!key.startsWith(prefix)) return true;
    // An erasure in another tab may have happened while /me was unavailable.
    const session = key.slice(prefix.length).split(':', 1)[0];
    try {
      return !!localStorage.getItem('speakup-forgot-' + decodeURIComponent(session) + ':' + user.id);
    } catch { return false; }
  });
}
if (current) keepAccountDrafts(current);
else if (!down) clearDrafts();

function redirectToLogin() {
  window.dispatchEvent(new Event('workspaceleave'));
  current = null;
  document.documentElement.hidden = true;
  const target = location.pathname.endsWith('toeic.html') ? 'toeic' : location.pathname.endsWith('english.html') ? 'english' :
    location.pathname.endsWith('dashboard.html') ? 'dashboard' :
    location.pathname.endsWith('profile.html') ? 'profile' : '';
  location.replace('/create-project.html' + (target ? '?return=' + target + '&exam=' +
    (new URLSearchParams(location.search).get('exam') === 'opic' ? 'opic' : 'toeic') : '') +
    (down ? (target ? '&' : '?') + 'down' : ''));
}

function leaveWorkspace() {
  clearDrafts();
  redirectToLogin();
}

if (!current && !['/', '/index.html', '/home.html', '/create-project.html'].includes(location.pathname)) {
  redirectToLogin();
  throw new Error('로그인이 필요합니다.');
}

window.addEventListener('storage', (e) => {
  if (e.key === ACTIVE_USER_KEY && e.newValue !== current?.id) leaveWorkspace();
  if (current && e.key?.startsWith('speakup-forgot-') && e.newValue && e.key.endsWith(scoped(''))) {
    clearDrafts(transcriptPrefix(e.key.slice('speakup-forgot-'.length, -scoped('').length)));
  }
});
async function verifyWorkspace() {
  if (!current) return;
  try {
    const response = await fetch('/api/auth/me', { cache: 'no-store' });
    if (response.status === 401) {
      // A recording in progress is saved first. The next check leaves the page.
      if (window.dispatchEvent(new Event('sessionexpired', { cancelable: true }))) leaveWorkspace();
    } else if (response.ok) {
      const id = (await response.json()).user?.id;
      if (typeof id === 'string' && id && id !== current?.id) leaveWorkspace();
    }
  } catch {
    /* Transient network loss must not terminate a recording. */
  }
}
window.addEventListener('focus', verifyWorkspace);
window.setInterval(verifyWorkspace, 60000);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    document.documentElement.hidden = true;
    location.reload();
  }
});
window.addEventListener('pagehide', () => {
  document.documentElement.hidden = true;
});

export function getActiveUser() {
  return current;
}

export async function updateDisplayName(name: string): Promise<SpeakupUser> {
  const result = await apiJson<{ user: SpeakupUser }>('/api/auth/me', {
    method: 'PATCH',
    body: JSON.stringify({ display_name: name }),
  });
  if (current?.id !== result.user.id) throw new Error('계정이 변경되었습니다.');
  current = result.user;
  return result.user;
}

function setActiveUser(user: SpeakupUser) {
  keepAccountDrafts(user);
  current = user;
  down = false;
  localStorage.setItem(ACTIVE_USER_KEY, user.id);
}

export async function clearActiveUser() {
  await apiJson('/api/auth/logout', { method: 'POST' });
  localStorage.removeItem(ACTIVE_USER_KEY);
  leaveWorkspace();
}

export function scoped(key: string) {
  if (!current) throw new Error('로그인이 필요합니다.');
  return key + ':' + current.id;
}

export async function signupUser(email: string, password: string, displayName: string): Promise<SpeakupUser> {
  const result = await apiJson<{ user: SpeakupUser }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, display_name: displayName }),
  });
  setActiveUser(result.user);
  return result.user;
}

export async function loginUser(email: string, password: string): Promise<SpeakupUser> {
  const result = await apiJson<{ user: SpeakupUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setActiveUser(result.user);
  return result.user;
}

export async function listRemoteSessions(userId: string): Promise<SpeakupSession[]> {
  const result = await apiJson<{ sessions: SpeakupSession[] }>(
    `/api/sessions?user_id=${encodeURIComponent(userId)}`,
  );
  return result.sessions;
}

export async function saveRemoteSession(payload: {
  id?: string;
  user_id: string;
  title: string;
  scenario: string;
  situation: string;
  focus_goals: string[];
  source?: string;
  status?: string;
  last_report?: unknown;
  interview?: import('./interview').Interview;
}, requestId?: string): Promise<SpeakupSession> {
  const result = await apiJson<{ session: SpeakupSession }>('/api/sessions', {
    method: 'POST',
    headers: requestId ? { 'Idempotency-Key': requestId } : undefined,
    body: JSON.stringify(payload),
  });
  return result.session;
}

export async function listAgentMessages(sessionId: string): Promise<AgentMessage[]> {
  const result = await apiJson<{ messages: AgentMessage[] }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/messages`,
  );
  return result.messages;
}

export async function saveAgentMessage(payload: {
  session_id: string;
  role: AgentMessage['role'];
  content: string;
  t?: number | null;
  metadata?: Record<string, unknown>;
}): Promise<AgentMessage> {
  const result = await apiJson<{ message: AgentMessage }>(
    `/api/sessions/${encodeURIComponent(payload.session_id)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        role: payload.role,
        content: payload.content,
        t: payload.t ?? null,
        metadata: payload.metadata ?? {},
      }),
    },
  );
  return result.message;
}
