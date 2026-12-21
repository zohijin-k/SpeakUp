import { scoped } from './app-api';
import { z } from 'zod';
const ranges = z.array(z.tuple([z.number(), z.number()]));
const list = z.array(z.string());
export const clarity = z.object({ source: z.string(), reason: z.string() }).nullish();
export const analysis = z.object({
  review: z
    .object({
      state: z.enum([
        'clear',
        'agreed',
        'amplified',
        'repeated',
        'silent',
        'quiet',
        'poor',
        'undecoded',
        'unaligned',
        'localized',
        'uncertain',
      ]),
      regions: z.array(z.object({ word: z.string(), start: z.number(), end: z.number() })),
    })
    .optional(),
  text: z.string(),
  words: z.array(
    z.object({ word: z.string(), start: z.number(), end: z.number(), prob: z.number().nullable() }),
  ),
  uncertain: list,
  confidence: z.number().nullable(),
  wpm: z.number().nullable(),
  fillers: list.nullable(),
  gaps: ranges.nullable(),
  metrics: z.object({
    seconds: z.number(),
    quiet: ranges,
    pitch: z.number().nullable(),
    volume: z.number().nullable(),
    emphasis: z.number().nullable(),
  }),
  feedback: z
    .object({
      status: z.enum(['complete', 'failed', 'withheld']).optional(),
      retry: z.object({ token: z.string(), text: z.string() }).optional(),
      topic: list,
      markers: z.record(z.string(), z.string().nullable()),
      links: list,
      distinct: z.number(),
      repeats: z.record(z.string(), z.number()),
      edits: z.array(
        z.object({ source: z.string(), replacement: z.string(), reason: z.string(), sentence: z.string() }),
      ),
      revised: z.string(),
      spoken: z.string().optional(),
      order: z.string().optional(),
      advice: z.string().optional(),
      ai: z.record(z.string(), z.string()).nullable(),
      scaffold: z.string(),
    })
    .nullable(),
});
export type Result = z.infer<typeof analysis>;
export interface Attempt {
  id: string;
  exam: string;
  question: string;
  title: string;
  created: number;
  audio: Blob;
  result?: Result;
}
// Commit the recording before evaluation so reloads and model outages are recoverable.
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(scoped('speakup-drills'), 1);
    req.onupgradeneeded = () => req.result.createObjectStore('answers', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
async function transaction<T>(
  fn: (store: IDBObjectStore) => IDBRequest<T>,
  mode: IDBTransactionMode = 'readonly',
) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('answers', mode);
    const request = fn(tx.objectStore('answers'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const save = (item: Attempt) => transaction((s) => s.put(item), 'readwrite');
export const load = (id: string): Promise<Attempt | undefined> => transaction((s) => s.get(id));
export const historyList = (): Promise<Attempt[]> => transaction((s) => s.getAll());
