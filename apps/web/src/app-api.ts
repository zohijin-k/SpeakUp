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
    if (r.ok) return ((await r.json()) as { user: SpeakupUser }).user;
    down = r.status !== 401;
    return null;
  })
  .catch(() => ((down = true), null));

function leaveWorkspace() {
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

if (!current && !['/', '/index.html', '/home.html', '/create-project.html'].includes(location.pathname)) {
  leaveWorkspace();
  throw new Error('로그인이 필요합니다.');
}

window.addEventListener('storage', (e) => {
  if (e.key === ACTIVE_USER_KEY && e.newValue !== current?.id) leaveWorkspace();
});
async function verifyWorkspace() {
  if (!current) return;
  try {
    const response = await fetch('/api/auth/me', { cache: 'no-store' });
    if (response.status === 401) {
      // A recording in progress is saved first. The next check leaves the page.
      if (window.dispatchEvent(new Event('sessionexpired', { cancelable: true }))) leaveWorkspace();
    } else if (response.ok && (await response.json()).user.id !== current?.id) leaveWorkspace();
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

function setActiveUser(user: SpeakupUser) {
  current = user;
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
}): Promise<SpeakupSession> {
  const result = await apiJson<{ session: SpeakupSession }>('/api/sessions', {
    method: 'POST',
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
