import type { Rng } from './rng';

const KEY = 'roomdrop.recentPrompts';
const LIMIT = 150;

export function loadRecentPrompts(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string').slice(-LIMIT) : [];
  } catch {
    return [];
  }
}

export function rememberPrompts(keys: string[]): void {
  try {
    if (typeof localStorage === 'undefined' || keys.length === 0) return;
    const next = [...loadRecentPrompts().filter((key) => !keys.includes(key)), ...keys].slice(-LIMIT);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
}

export function pickFresh<T>(items: T[], keyOf: (item: T) => string, used: string[], recent: string[], rng: Rng): T {
  if (items.length === 0) throw new Error('No prompts');
  const unused = items.filter((item) => !used.includes(keyOf(item)));
  const fresh = unused.filter((item) => !recent.includes(keyOf(item)));
  const pool = fresh.length ? fresh : unused.length ? unused : items.filter((item) => !recent.includes(keyOf(item)));
  const pick = (pool.length ? pool : items)[Math.floor(rng() * (pool.length ? pool.length : items.length))]!;
  return pick;
}

export function takeUnique<T>(items: T[], count: number, keyOf: (item: T) => string, used: string[], recent: string[], rng: Rng): T[] {
  const chosen: T[] = [];
  const blocked = [...used];
  for (let i = 0; i < count; i += 1) {
    const item = pickFresh(items, keyOf, blocked, recent, rng);
    chosen.push(item);
    blocked.push(keyOf(item));
  }
  return chosen;
}
