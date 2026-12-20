import { modes, type Mode, type MediaKind } from './practice/mode';
import type { Capture } from './recorder/canvas-record';
import { getActiveUser, scoped } from './app-api';
import type { ComprehensiveReport } from './review/types';

const STORAGE_KEY = 'speakup-completed-sessions';
const PENDING_KEY = 'speakup-pending-analysis';
const DB_NAME = 'speakup-media';
const DB_VERSION = 1;
const STORE_NAME = 'pending-media';

export type Stage = 'recording' | 'media' | 'stt' | 'signals' | 'rules' | 'ai' | 'save';
export type Stages = Partial<
  Record<Stage, { status: 'running' | 'complete' | 'failed' | 'withheld'; error?: string }>
>;

export interface SessionMeta {
  mode?: Mode; // Absent for pre-Phase 2 records and uploads.
  attempt?: string;
  stages?: Stages;
  sessionId: string;
  projectId?: string;
  project: string;
  goal: string[];
  type: string;
  situation?: string;
  // One answer of an interview session. follow: an answer to the follow-up question of another attempt.
  mock?: import('./mock-interview').MockAttempt;
  question?: { index: number; total: number; text: string; follow?: { id: string; from: string; base: string } };
  source: 'live' | 'upload';
  createdAt: string;
}

export interface LiveCoachingEvent {
  id: string;
  t: number;
  duration_s: number;
  axis: string;
  key: string;
  level: 'info' | 'warn' | 'critical';
  title: string;
  message: string;
  impact: number;
  metric?: string;
  value?: number | string | boolean | null;
  window_seconds?: number;
  metadata?: Record<string, unknown>;
}

export interface CompletedSession extends SessionMeta {
  events?: { kind: string; t_end: number; metrics?: Record<string, number> }[];
  report: ComprehensiveReport;
  answer?: { text: string; review: import('./interview').AnswerReview }; // text: corrected by the learner.
  mediaId?: string;
  filename?: string;
  mimeType?: string;
  // Legacy dual recordings only.
  avatarMediaId?: string;
  avatarFilename?: string;
  avatarMimeType?: string;
  liveEvents?: LiveCoachingEvent[];
}

export interface PendingAnalysis extends SessionMeta {
  sessionGoals?: string[];
  analysisAudioId?: string;
  visionComplete?: boolean;
  audio?: import('./ws/client').AudioAnalysisResult;
  report?: ComprehensiveReport;
  events?: { kind: string; t_end: number; metrics?: Record<string, number> }[];
  mediaId: string;
  filename: string;
  mimeType: string;
  avatarMediaId?: string;
  avatarFilename?: string;
  avatarMimeType?: string;
  scenario: string;
  liveEvents?: LiveCoachingEvent[];
}

interface Binding {
  attempt: string;
  mode: Mode;
  kind: MediaKind;
}

interface StoredMedia {
  binding?: Binding;
  id: string;
  blob: Blob;
  filename: string;
  mimeType: string;
  createdAt: string;
}

function canUseDomStorage(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getCompletedSessions(): CompletedSession[] {
  if (!canUseDomStorage()) return [];
  const sessions = parseJson<CompletedSession[]>(localStorage.getItem(scoped(STORAGE_KEY)), []);
  sessions.forEach(respectErasure);
  return sessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getCompletedSession(sessionId: string): CompletedSession | null {
  return (
    getCompletedSessions().find(
      (session) => session.attempt === sessionId || session.sessionId === sessionId,
    ) ?? null
  );
}

export function saveCompletedSession(session: CompletedSession): void {
  if (!canUseDomStorage()) return;
  respectErasure(session);
  const sessions = getCompletedSessions().filter(
    (item) => (item.attempt ?? item.sessionId) !== (session.attempt ?? session.sessionId),
  );
  sessions.unshift(session);
  localStorage.setItem(scoped(STORAGE_KEY), JSON.stringify(sessions));
}

function pendingKey(
  id = new URLSearchParams(location.search).get('attempt') ||
    new URLSearchParams(location.search).get('session'),
) {
  return scoped(PENDING_KEY) + ':' + id;
}

export function getPendingAnalysis(): PendingAnalysis | null {
  if (!canUseDomStorage()) return null;
  return parseJson<PendingAnalysis | null>(localStorage.getItem(pendingKey()), null);
}

export function setPendingAnalysis(payload: PendingAnalysis): void {
  if (!canUseDomStorage()) return;
  respectErasure(payload);
  localStorage.setItem(pendingKey(payload.attempt ?? payload.sessionId), JSON.stringify(payload));
}

// Submitted recordings without a report, newest first. A failed AI review already has its report.
export function unfinishedAnalyses(): PendingAnalysis[] {
  if (!canUseDomStorage()) return [];
  const prefix = scoped(PENDING_KEY) + ':';
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => parseJson<PendingAnalysis | null>(localStorage.getItem(key), null))
    .filter((p): p is PendingAnalysis => !!p?.sessionId && !getCompletedSession(p.attempt ?? p.sessionId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const FORGOT = 'speakup-forgot-';

export function interviewErased(id: string) {
  return !!localStorage.getItem(scoped(FORGOT + id));
}

// Storage events are only delivered to other tabs. Scope them to the signed-in user.
export function onInterviewErased(handler: (id: string) => void) {
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || !event.newValue || !event.key?.startsWith(FORGOT) || !getActiveUser()) return;
    const suffix = scoped('');
    if (event.key.endsWith(suffix)) handler(event.key.slice(FORGOT.length, -suffix.length));
  });
}

// A different tab may still be finishing an older answer.
function respectErasure(row: CompletedSession | PendingAnalysis) {
  if ((!row.question && !row.mock && !('answer' in row && row.answer)) || !interviewErased(row.sessionId)) return;
  delete row.question;
  delete row.mock;
  if ('answer' in row) delete row.answer;
  row.project = 'AI 면접';
  row.situation = '';
}

// Include partial reports with a pending AI retry, even though they are also completed.
export function clearInterviewRecords(id: string, generated: string) {
  localStorage.setItem(scoped(FORGOT + id), '1');
  const clean = (row: CompletedSession | PendingAnalysis) => {
    if (row.sessionId !== id) return;
    delete row.question;
    delete row.mock;
    if ('answer' in row) delete row.answer;
    if (row.project === generated) row.project = 'AI 면접';
    if (row.situation === generated) row.situation = 'AI 면접';
  };
  const sessions = parseJson<CompletedSession[]>(localStorage.getItem(scoped(STORAGE_KEY)), []);
  sessions.forEach(clean);
  localStorage.setItem(scoped(STORAGE_KEY), JSON.stringify(sessions));
  for (const key of Object.keys(localStorage).filter(k => k.startsWith(scoped(PENDING_KEY) + ':'))) {
    const row = parseJson<PendingAnalysis | null>(localStorage.getItem(key), null);
    if (row?.sessionId !== id) continue;
    clean(row);
    setPendingAnalysis(row);
  }
}

export function clearPendingAnalysis(): void {
  if (!canUseDomStorage()) return;
  localStorage.removeItem(pendingKey());
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(scoped(DB_NAME), DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore, setResult: (value: T) => void, reject: (reason?: unknown) => void) => void,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    let result: T;
    let settled = false;
    const fail = (reason?: unknown) => {
      if (settled) return;
      settled = true;
      db.close();
      reject(reason);
    };
    action(
      store,
      (value) => {
        result = value;
      },
      fail,
    );
    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      db.close();
      resolve(result);
    };
    tx.onerror = () => fail(tx.error ?? new Error('indexedDB transaction failed'));
    tx.onabort = () => fail(tx.error ?? new Error('indexedDB transaction aborted'));
  });
}

export async function savePendingMedia(
  blob: Blob,
  filename: string,
  mimeType: string,
  binding?: Binding,
): Promise<string> {
  const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload: StoredMedia = {
    binding,
    id,
    blob,
    filename,
    mimeType,
    createdAt: new Date().toISOString(),
  };
  await withStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.put(payload);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('media save failed'));
  });
  return id;
}

export async function loadPendingMedia(mediaId: string): Promise<StoredMedia | null> {
  return withStore<StoredMedia | null>('readonly', (store, resolve, reject) => {
    const request = store.get(mediaId);
    request.onsuccess = () => resolve((request.result as StoredMedia | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error('media load failed'));
  });
}

export async function clearPendingMedia(mediaId: string): Promise<void> {
  await withStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.delete(mediaId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('media delete failed'));
  });
}

// Reuse IDs after a quota failure. Legacy uploads are deliberately unbound.
export function captureStorage(capture: Capture, attempt: string) {
  let mediaId: string | undefined;
  let analysisAudioId: string | undefined;
  const { mode, media } = capture;
  const filename = attempt + '.' + modes[mode].media + '.webm';
  return async () => {
    mediaId ??= await savePendingMedia(media, filename, media.type, { attempt, mode, kind: modes[mode].media });
    if (capture.mode === 'avatar') {
      const { audio } = capture;
      analysisAudioId ??= await savePendingMedia(audio, attempt + '.audio.webm', audio.type, {
        attempt,
        mode,
        kind: 'audio',
      });
    }
    return { mode, mediaId, filename, mimeType: media.type, analysisAudioId };
  };
}

export async function sessionMedia(
  session: PendingAnalysis | CompletedSession,
  purpose: 'analysis' | 'replay' | 'legacyAvatar',
) {
  const mode = session.mode;
  if (mode && (purpose === 'legacyAvatar' || !Object.hasOwn(modes, mode))) return null;
  const id =
    purpose === 'legacyAvatar'
      ? session.avatarMediaId
      : purpose === 'analysis' && mode === 'avatar'
        ? (session as PendingAnalysis).analysisAudioId
        : session.mediaId;
  if (!id) return null;
  const stored = await loadPendingMedia(id);
  if (!stored) return null;
  const binding = stored.binding;
  if (!mode) return binding ? null : stored;
  const kind = modes[mode][purpose === 'analysis' ? 'analysis' : 'media'];
  if (
    !binding ||
    binding.mode !== mode ||
    binding.kind !== kind ||
    binding.attempt !== session.attempt ||
    !stored.blob.type.startsWith(kind === 'audio' ? 'audio/' : 'video/')
  )
    return null;
  return stored;
}
