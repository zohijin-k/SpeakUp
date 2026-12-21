import { scoped } from '../app-api';
import { analysis, clarity } from '../drills';
import { z } from 'zod';
import type { Picked, Setup } from './plan';
const edit = z.object({
  source: z.string(),
  replacement: z.string(),
  reason: z.string(),
  sentence: z.string(),
});
export const task = z.object({
  status: z.enum(['complete', 'partial', 'withheld', 'failed']),
  signals: z.record(z.string(), z.string()),
  evidence: z.record(z.string(), z.string()),
  grammar: z.array(edit),
  clarity,
  style: z.array(edit),
  silent: z.boolean(),
});
export const grade = analysis.extend({ task });
export interface Answer {
  id: string;
  elapsed: number;
  created: number;
  plays: number;
  skipped: boolean;
  interrupted?: boolean;
  result?: z.infer<typeof grade>;
  original?: z.infer<typeof grade>;
  confirmed?: { text: string; task: z.infer<typeof task> };
  failed?: boolean;
  reviewed?: boolean;
}
export interface Run extends Setup {
  id: string;
  created: number;
  rev: number;
  mock: boolean;
  questions: Picked[];
  answers: Answer[];
  plays: number;
  delta?: number;
  end?: string;
}
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open(scoped('speakup-opic-v1'), 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('runs', { keyPath: 'id' });
    r.result.createObjectStore('clips');
    r.result.createObjectStore('drafts');
  };
  r.onerror = () => reject(r.error);
  r.onsuccess = () => resolve(r.result);
});
async function transact<T>(
  names: string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => IDBRequest<T>,
) {
  const database = await db;
  return new Promise<T>((resolve, reject) => {
    const tx = database.transaction(names, mode);
    const req = fn(tx);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error || Error('다른 탭에서 변경되었습니다. 기록을 다시 열어 주세요.'));
  });
}
export async function list(): Promise<Run[]> {
  const rows: Run[] = await transact(['runs'], 'readonly', (tx) => tx.objectStore('runs').getAll());
  return rows.sort((a, b) => b.created - a.created);
}
export const audio = (id: string): Promise<Blob | undefined> =>
  transact(['clips'], 'readonly', (tx) => tx.objectStore('clips').get(id));
const range = (run: Run) =>
  IDBKeyRange.bound([run.id, run.answers.length, 0], [run.id, run.answers.length, Infinity]);
export async function checkpoint(run: Run, index: number, blob: Blob, elapsed: number) {
  const rev = run.rev;
  await transact(['drafts', 'runs'], 'readwrite', (tx) => {
    const req = tx.objectStore('runs').get(run.id);
    req.onsuccess = () => {
      if (req.result?.rev === rev)
        tx.objectStore('drafts').put({ blob, elapsed }, [run.id, run.answers.length, index]);
    };
    return req;
  });
}
export async function draft(run: Run) {
  const parts: { blob: Blob; elapsed: number }[] = await transact(['drafts'], 'readonly', (tx) =>
    tx.objectStore('drafts').getAll(range(run)),
  );
  if (parts.length)
    return {
      blob: new Blob(
        parts.map((p) => p.blob),
        { type: 'audio/webm' },
      ),
      elapsed: parts.at(-1)!.elapsed,
    };
}
export async function save(old: Run, patch: Partial<Run>, blob?: Blob) {
  const next = { ...old, ...patch, rev: old.rev + 1 };
  await transact(['runs', 'clips', 'drafts'], 'readwrite', (tx) => {
    const runs = tx.objectStore('runs'),
      req = runs.get(old.id);
    req.onsuccess = () => {
      if ((req.result?.rev ?? 0) !== old.rev) return tx.abort();
      if (next.end || next.answers.length > old.answers.length) tx.objectStore('drafts').delete(range(old));
      runs.put(next);
      if (blob) tx.objectStore('clips').add(blob, next.answers.at(-1)!.id);
    };
    return req;
  });
  Object.assign(old, next);
}
// Keep two tabs from merging audio chunks for the same question.
export async function exclusive(run: Run, fn: () => Promise<void>, live = false) {
  if (!navigator.locks) return fn();
  await navigator.locks.request('opic:' + run.id, { ifAvailable: true }, async (lock) => {
    if (!lock) throw Error('다른 탭에서 진행 중인 연습입니다. 먼저 해당 탭을 닫아 주세요.');
    await fn();
    if (live)
      await new Promise<void>((resolve) =>
        window.addEventListener('pagehide', () => resolve(), { once: true }),
      );
  });
}
export async function remove(run: Run) {
  return exclusive(run, () => erase(run));
}
async function erase(run: Run) {
  await transact(['runs', 'clips', 'drafts'], 'readwrite', (tx) => {
    const runs = tx.objectStore('runs'),
      req = runs.get(run.id);
    req.onsuccess = () => {
      if (req.result?.rev !== run.rev) return tx.abort();
      for (const a of run.answers) tx.objectStore('clips').delete(a.id);
      tx.objectStore('drafts').delete(range(run));
      runs.delete(run.id);
    };
    return req;
  });
}
export function concerns(answer: Answer, q: Picked) {
  const grade = answer.result,
    t = answer.confirmed?.task ?? grade?.task;
  const items: string[] = [];
  if (!answer.reviewed) items.push('미복습');
  if (answer.skipped || t?.silent) items.push('무응답');
  else if (!t || t.status === 'failed') items.push('분석 재시도');
  else if (t.status !== 'complete') items.push('과제 근거 확인');
  if (t?.grammar.length)
    items.push(...(answer.confirmed ? t.grammar.map((e) => e.reason) : ['문법 후보 전사 확인']));
  if (grade) {
    const m = grade.metrics;
    if ((grade.fillers?.length || 0) >= Math.max(3, m.seconds / 10)) items.push('필러');
    // The raw level can stay below the threshold even during a verified utterance.
    if (m.quiet.some(([a, b]) => b - a >= 3)) items.push('긴 저음량 구간');
    if (
      ['past', 'event', 'opinion', 'compare'].includes(q.question_type) &&
      !t?.signals['문장 연결'] &&
      !t?.signals['시간 순서'] &&
      !t?.signals['이유 연결']
    )
      items.push('연결 표현 확인');
  }
  return items;
}
export const route = 'english.html?exam=opic';
export const reviewUrl = (run: Run, i: number) => route + '&run=' + encodeURIComponent(run.id) + '&take=' + i;
export const repeatUrl = (q: Picked) => route + '&practice=' + encodeURIComponent(q.question_id);
