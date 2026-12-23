export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomRng(): Rng {
  return Math.random;
}

export function pickIndex(length: number, rng: Rng): number {
  if (length <= 0) return 0;
  return Math.floor(rng() * length) % length;
}

export function pickOne<T>(items: T[], rng: Rng): T {
  return items[pickIndex(items.length, rng)] as T;
}

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const next = items.slice();
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = next[i] as T;
    next[i] = next[j] as T;
    next[j] = tmp;
  }
  return next;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode(rng: Rng = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += CODE_ALPHABET[pickIndex(CODE_ALPHABET.length, rng)];
  }
  return code;
}
