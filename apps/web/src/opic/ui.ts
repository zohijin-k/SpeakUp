import './desk.css';
import { playable } from '../playback';
export const root = document.querySelector('main')!;
root.id = 'interview';
export function esc(value: unknown) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
export const byId = (id: string) => document.getElementById(id)!;
type Handler = () => unknown;
const handlers = new Map<number, Handler>();
let serial = 0;
export function btn(label: string, click: Handler, style = 'btn') {
  handlers.set(++serial, click);
  return '<button type="button" class="' + style + '" data-action="' + serial + '">' + label + '</button>';
}
export const primary = (label: string, click: Handler) => btn(label, click, 'btn btn-primary');
export function note(message: string) {
  const alert = byId('feedback');
  if (alert) {
    alert.textContent = message;
    alert.parentElement!.scrollTop = 0;
    alert.nextElementSibling?.scrollTo(0, 0);
  }
}
root.addEventListener('click', async (e) => {
  const el = (e.target as Element).closest<HTMLButtonElement>('button[data-action]');
  if (!el || el.disabled) return;
  el.disabled = true;
  try {
    await handlers.get(Number(el.dataset.action))?.();
  } catch (error) {
    note(error instanceof Error ? error.message : '작업을 마치지 못했어요. 다시 시도해 주세요.');
  } finally {
    el.disabled = false;
  }
});
// A double click must not press the control that has just taken the same place.
export function settle(ms = 600) {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-action]'));
  for (const b of buttons) b.disabled = true;
  setTimeout(() => {
    for (const b of buttons) b.disabled = false;
  }, ms);
}
let objectUrls: string[] = [];
// `foot` keeps the next action in view while only the body above it scrolls.
export function page(title: string, content: string, side = '', stage = false, foot = '') {
  objectUrls.forEach((url) => URL.revokeObjectURL(url));
  objectUrls = [];
  root.innerHTML =
    '<header class="row"><h1>' +
    title +
    '</h1>' +
    side +
    '</header><section class="paper"><p class="note" role="alert" id="feedback"></p><div class="' +
    (stage ? 'stage' : 'body') +
    '">' +
    content +
    '</div>' +
    (foot ? '<div class="foot">' + foot + '</div>' : '') +
    '</section>';
  const current = new Set(
    Array.from(root.querySelectorAll<HTMLElement>('[data-action]'), (e) => Number(e.dataset.action)),
  );
  for (const key of handlers.keys()) if (!current.has(key)) handlers.delete(key);
}
export async function player(blob?: Blob, id = 'answer') {
  const el = byId(id) as HTMLAudioElement;
  if (!el || !blob) return;
  const sound = await playable(blob);
  if (el.isConnected) objectUrls.push((el.src = URL.createObjectURL(sound)));
}
