import { useSyncExternalStore } from 'react';

/** Up to three flats to compare. Only ids are stored (localStorage), no personal data. */
export const LIMIT = 3;
const KEY = 'compare';
const listeners = new Set<() => void>();
let cache: number[] | null = null;

function read(): number[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    cache = Array.isArray(raw)
      ? [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, LIMIT)
      : [];
  } catch {
    cache = [];
  }
  return cache;
}
function write(ids: number[]) {
  cache = ids;
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* private mode: keep it in memory */
  }
  listeners.forEach((l) => l());
}
window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    cache = null;
    listeners.forEach((l) => l());
  }
});
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export const useCompare = () => useSyncExternalStore(subscribe, read);
export const compared = () => read();
/** Adds an id. Returns false when three flats are already selected; nothing is replaced automatically. */
export function add(id: number) {
  const ids = read();
  if (ids.includes(id)) return true;
  if (ids.length >= LIMIT) return false;
  write([...ids, id]);
  return true;
}
export const remove = (id: number) => write(read().filter((i) => i !== id));
export const clear = () => write([]);
