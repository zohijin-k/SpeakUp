import { scoped } from '../app-api';
import { analysis, clarity } from '../drills';
import { z } from 'zod';

export const labels = {
  read: '지문 읽기',
  photo: '사진 묘사',
  interview: '질문 답변',
  schedule: '자료 활용',
  opinion: '의견 제시',
};
export type Kind = keyof typeof labels;
export interface Question {
  id: string;
  set: number;
  number: number;
  kind: Kind;
  topic: string;
  level: string;
  prompt: string;
  prepare: number;
  seconds: number;
  preview: number;
  plays: number;
  audio: string | null;
  intro?: string;
  direction?: string;
  context?: string;
  image?: string;
  sheet?: { title: string; venue: string; date: string; rows: [string, string][] };
}
const edit = z.object({
  source: z.string(),
  replacement: z.string(),
  sentence: z.string(),
  reason: z.string(),
});
export const graded = analysis.extend({
  task: z.object({
    status: z.enum(['checked', 'partial', 'withheld']),
    checks: z.array(z.object({ label: z.string(), quote: z.string().nullable() })),
    grammar: z.array(edit),
    clarity,
    style: z.array(edit),
    corrected: z.string(),
    spoken: z.string(),
    notes: z.array(z.string()),
    repeated: z.array(z.string()),
    reading: z
      .object({ matched: z.number(), total: z.number(), changes: z.array(z.string()), end: z.boolean() })
      .nullable(),
    coverage: z.boolean().nullable(),
    active: z.number().nullable(),
  }),
});
export type Grade = z.infer<typeof graded>;
export interface Take {
  id: string;
  question: string;
  elapsed: number;
  bytes: number;
  result?: Grade;
  confirmed?: { text: string; task: Grade['task'] };
}
export interface Run {
  id: string;
  created: number;
  mode: 'mock' | 'drill';
  timed: boolean;
  questions: string[];
  takes: Take[];
  complete: boolean;
  reason: string;
}
// A run is interrupted by default. Only the final clip transaction can mark it complete.
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(scoped('speakup-toeic-v1'), 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('runs', { keyPath: 'id' });
    request.result.createObjectStore('audio');
  };
  request.onerror = () => reject(request.error);
  request.onsuccess = () => resolve(request.result);
});
async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  call: (tx: IDBTransaction) => IDBRequest<T>,
) {
  const connection = await db;
  return new Promise<T>((resolve, reject) => {
    const tx = connection.transaction(stores, mode);
    const result = call(tx);
    tx.oncomplete = () => resolve(result.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const list = async (): Promise<Run[]> => {
  const rows: Run[] = await transact(['runs'], 'readonly', (tx) => tx.objectStore('runs').getAll());
  return rows.sort((a, b) => b.created - a.created);
};
export const audio = (id: string): Promise<Blob> =>
  transact(['audio'], 'readonly', (tx) => tx.objectStore('audio').get(id));
export async function save(run: Run, take?: Take, blob?: Blob) {
  await transact(['audio', 'runs'], 'readwrite', (tx) => {
    if (take && blob) tx.objectStore('audio').add(blob, take.id);
    return tx.objectStore('runs').put(run);
  });
}

// Re-read inside the transaction. A delayed analysis in another tab must not
// revert other answers or replace a completed attempt with an older snapshot.
export async function annotate(run: Run, take: Take, patch: Pick<Take, 'result' | 'confirmed'>) {
  await transact(['runs'], 'readwrite', (tx) => {
    const store = tx.objectStore('runs');
    const request: IDBRequest<Run> = store.get(run.id);
    request.onsuccess = () => {
      const stored = request.result;
      const item = stored?.takes.find((t) => t.id === take.id);
      if (!item) {
        tx.abort();
        return;
      }
      Object.assign(item, patch);
      store.put(stored);
    };
    return request;
  });
  Object.assign(take, patch);
}

// The whole import commits once. A collision on an audio key aborts the batch.
export async function mergeHistory(runs: Run[], clips: Map<string, Blob>) {
  const connection = await db;
  return new Promise<number>((resolve, reject) => {
    const tx = connection.transaction(['runs', 'audio'], 'readwrite');
    const records = tx.objectStore('runs');
    const sound = tx.objectStore('audio');
    let added = 0;
    tx.oncomplete = () => resolve(added);
    tx.onabort = () => reject(tx.error);
    for (const run of runs) {
      const existing = records.getKey(run.id);
      existing.onsuccess = () => {
        if (existing.result !== undefined) return;
        records.add(run);
        for (const take of run.takes) sound.add(clips.get(take.id)!, take.id);
        added++;
      };
    }
  });
}
