import { shuffle, type Rng } from '../rng';

export function foreheadDeckNames(decks: Record<string, string[]>): string[] {
  return Object.keys(decks);
}

export function faceoffPairs(playerIds: string[], rng: Rng): Array<[string, string]> {
  const order = shuffle(playerIds, rng);
  return order.map((id, index) => [id, order[(index + 1) % order.length]!] as [string, string]);
}

export function stemClue(value: string): string {
  const word = value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ses') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) return word.slice(0, -1);
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2);
  return word;
}

export function cancelledClueIds(clues: Record<string, string>): string[] {
  const groups = new Map<string, string[]>();
  for (const [id, text] of Object.entries(clues)) {
    const stem = stemClue(text);
    if (!stem) continue;
    groups.set(stem, [...(groups.get(stem) ?? []), id]);
  }
  return [...groups.values()].filter((ids) => ids.length > 1).flat();
}

export type CipherColor = 'red' | 'blue' | 'neutral' | 'assassin';

export function buildCipherKey(words: string[], start: 'red' | 'blue', rng: Rng): Array<{ word: string; color: CipherColor }> {
  const picked = shuffle(words, rng).slice(0, 25);
  const colors: CipherColor[] = [
    ...Array(start === 'red' ? 9 : 8).fill('red'),
    ...Array(start === 'blue' ? 9 : 8).fill('blue'),
    ...Array(7).fill('neutral'),
    'assassin',
  ] as CipherColor[];
  return picked.map((word, index) => ({ word, color: colors[index]! }));
}

export function assignHandsRoles(playerIds: string[], rng: Rng): Record<string, 'mafia' | 'detective' | 'doctor' | 'villager'> {
  const ids = shuffle(playerIds, rng);
  const mafiaCount = Math.max(1, Math.floor(ids.length / 4));
  const roles: Record<string, 'mafia' | 'detective' | 'doctor' | 'villager'> = {};
  ids.forEach((id, index) => {
    if (index < mafiaCount) roles[id] = 'mafia';
    else if (index === mafiaCount) roles[id] = 'detective';
    else if (index === mafiaCount + 1) roles[id] = 'doctor';
    else roles[id] = 'villager';
  });
  return roles;
}

export function handsWinner(alive: string[], roles: Record<string, string>): 'mafia' | 'town' | null {
  const mafia = alive.filter((id) => roles[id] === 'mafia').length;
  const town = alive.length - mafia;
  if (mafia === 0) return 'town';
  if (mafia >= town) return 'mafia';
  return null;
}

export function majorityTarget(votes: Record<string, string>): string | null {
  const counts: Record<string, number> = {};
  for (const target of Object.values(votes)) counts[target] = (counts[target] ?? 0) + 1;
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  if (ranked[1] && ranked[1][1] === ranked[0]![1]) return null;
  return ranked[0]![0];
}
