import { closeEnough, fuzzyMatch, normalizeAnswer } from './normalize';

export function assignSpy(
  playerIds: string[],
  locations: Array<{ name: string; roles: string[] }>,
  rng: () => number,
): {
  spyId: string;
  location: string;
  roles: Record<string, string>;
} {
  const spyId = playerIds[Math.floor(rng() * playerIds.length)] ?? playerIds[0]!;
  const picked = locations[Math.floor(rng() * locations.length)] ?? locations[0]!;
  const jobs = [...picked.roles];
  for (let i = jobs.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = jobs[i]!;
    jobs[i] = jobs[j]!;
    jobs[j] = swap;
  }
  const roles: Record<string, string> = {};
  let next = 0;
  for (const id of playerIds) {
    if (id === spyId) {
      roles[id] = 'Spy';
      continue;
    }
    roles[id] = jobs[next % jobs.length] ?? 'Guest';
    next += 1;
  }
  return { spyId, location: picked.name, roles };
}

export type SpyOutcome =
  | { kind: 'spy-caught'; accuserId: string }
  | { kind: 'innocent-convicted' }
  | { kind: 'spy-survived' }
  | { kind: 'spy-guess'; correct: boolean };

export function scoreSpyRound(playerIds: string[], spyId: string, outcome: SpyOutcome): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  if (outcome.kind === 'spy-guess') {
    if (outcome.correct) deltas[spyId] = 4;
    else {
      for (const id of playerIds) if (id !== spyId) deltas[id] = 1;
    }
    return deltas;
  }
  if (outcome.kind === 'spy-caught') {
    for (const id of playerIds) {
      if (id === spyId) continue;
      deltas[id] = id === outcome.accuserId ? 2 : 1;
    }
    return deltas;
  }
  if (outcome.kind === 'innocent-convicted') {
    deltas[spyId] = 4;
    return deltas;
  }
  deltas[spyId] = 2;
  return deltas;
}

export function spyAskTargets(playerIds: string[], askerId: string, blockedAskId?: string): string[] {
  return playerIds.filter((id) => id !== askerId && id !== blockedAskId);
}

/** Even tables play N steps. Odd tables add one final guess by the chain starter so the chain ends on a guess. */
export function sketchStepCount(playerCount: number): number {
  return playerCount % 2 === 0 ? playerCount : playerCount + 1;
}

export function sketchActorId(playerIds: string[], chainIndex: number, step: number): string {
  return playerIds[(chainIndex + step) % playerIds.length]!;
}

export function sketchStepKind(step: number): 'draw' | 'guess' {
  return step % 2 === 0 ? 'draw' : 'guess';
}

export const SKETCH_LOGICAL_WIDTH = 600;
export const SKETCH_LOGICAL_HEIGHT = 800;

export function strokeWeight(strokes: Array<{ points: Array<[number, number]> }>): number {
  return strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
}

export const SKETCH_WIDTHS = [3, 6, 11] as const;

export function simplifyStrokes(strokes: Array<{ color: string; width?: number; points: Array<[number, number]> }>): Array<{ color: string; width: number; points: Array<[number, number]> }> {
  const simplify = (minDist: number) =>
    strokes.map((stroke) => {
      const points: Array<[number, number]> = [];
      for (const [x, y] of stroke.points) {
        const point: [number, number] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
        const prev = points[points.length - 1];
        if (prev && Math.hypot(point[0] - prev[0], point[1] - prev[1]) < minDist) continue;
        points.push(point);
      }
      if (stroke.points.length > 0 && points.length === 0) {
        const [x, y] = stroke.points[0]!;
        points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
      }
      const width = SKETCH_WIDTHS.includes(stroke.width as (typeof SKETCH_WIDTHS)[number]) ? stroke.width! : 6;
      return { color: stroke.color.slice(0, 16), width, points };
    }).filter((stroke) => stroke.points.length > 0);

  let minDist = 0.8;
  let simplified = simplify(minDist);
  let json = JSON.stringify(simplified);
  while (json.length > 400000 && minDist < 6) {
    minDist += 0.6;
    simplified = simplify(minDist);
    json = JSON.stringify(simplified);
  }
  return simplified;
}

export function dialZone(guess: number, target: number): { zone: 'bullseye' | 'close' | 'near' | 'miss'; points: number } {
  const dist = Math.abs(guess - target);
  if (dist <= 5) return { zone: 'bullseye', points: 4 };
  if (dist <= 10) return { zone: 'close', points: 3 };
  if (dist <= 20) return { zone: 'near', points: 2 };
  return { zone: 'miss', points: 0 };
}

export function scoreDial(playerIds: string[], clueGiverId: string, target: number, guesses: Record<string, number>): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  let total = 0;
  for (const [id, guess] of Object.entries(guesses)) {
    if (id === clueGiverId) continue;
    const points = dialZone(guess, target).points * 25;
    deltas[id] = points;
    total += points;
  }
  deltas[clueGiverId] = Math.round(total / 2);
  return deltas;
}

export function scoreHerd(
  answers: Record<string, string>,
  pinkCow: boolean,
): { deltas: Record<string, number>; groups: Record<string, string[]>; winnerKey: string | null } {
  const groups: Record<string, string[]> = {};
  for (const [id, raw] of Object.entries(answers)) {
    const key = normalizeAnswer(raw) || `unique:${id}`;
    let matched = Object.keys(groups).find((existing) => closeEnough(existing, key));
    if (!matched) matched = key;
    groups[matched] = [...(groups[matched] ?? []), id];
  }
  let winnerKey: string | null = null;
  let best = 0;
  for (const [key, ids] of Object.entries(groups)) {
    if (ids.length > best) {
      best = ids.length;
      winnerKey = key;
    }
  }
  const deltas: Record<string, number> = {};
  for (const [id] of Object.entries(answers)) deltas[id] = 0;
  if (winnerKey && best > 1) {
    for (const id of groups[winnerKey] ?? []) deltas[id] = 100;
  }
  if (pinkCow) {
    for (const ids of Object.values(groups)) {
      if (ids.length === 1) deltas[ids[0]!] = (deltas[ids[0]!] ?? 0) - 25;
    }
  }
  return { deltas, groups, winnerKey };
}

export function closestGuess(answer: number, guesses: Record<string, number>): string[] {
  let best = Number.POSITIVE_INFINITY;
  const winners: string[] = [];
  for (const [id, value] of Object.entries(guesses)) {
    const dist = Math.abs(value - answer);
    if (dist < best) {
      best = dist;
      winners.length = 0;
      winners.push(id);
    } else if (dist === best) winners.push(id);
  }
  return winners;
}

export function rankGuesstimates(
  answer: number,
  guesses: Record<string, number>,
): Array<{ id: string; guess: number; off: number }> {
  return Object.entries(guesses)
    .map(([id, guess]) => ({ id, guess, off: Math.abs(guess - answer) }))
    .sort((a, b) => a.off - b.off || a.guess - b.guess || a.id.localeCompare(b.id));
}

export function scoreGuesstimate(
  playerIds: string[],
  answer: number,
  guesses: Record<string, number>,
  bets: Record<string, string>,
): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  const winners = closestGuess(answer, guesses);
  for (const id of winners) deltas[id] = (deltas[id] ?? 0) + 100;
  for (const [bettor, target] of Object.entries(bets)) {
    if (winners.includes(target)) deltas[bettor] = (deltas[bettor] ?? 0) + 50;
  }
  return deltas;
}

export function scoreTruths(
  playerIds: string[],
  ownerId: string,
  lieIndex: number,
  votes: Record<string, number>,
): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  for (const [voter, pick] of Object.entries(votes)) {
    if (voter === ownerId) continue;
    if (pick === lieIndex) deltas[voter] = (deltas[voter] ?? 0) + 100;
    else deltas[ownerId] = (deltas[ownerId] ?? 0) + 50;
  }
  return deltas;
}

export const BLITZ_BASE_POINTS = 100;
export const BLITZ_ALLITERATION_POINTS = 200;

export function blitzWords(answer: string): string[] {
  return answer
    .trim()
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
}

export function blitzStartsWithLetter(answer: string, letter: string): boolean {
  const first = blitzWords(answer)[0];
  return Boolean(first && first[0]!.toLowerCase() === letter.toLowerCase());
}

export function blitzAlliteration(answer: string, letter: string): boolean {
  const words = blitzWords(answer);
  if (words.length < 2) return false;
  const want = letter.toLowerCase();
  return words.every((word) => word[0]!.toLowerCase() === want);
}

export function scoreBlitz(
  playerIds: string[],
  answers: Record<string, Record<string, string>>,
  vetoed: Record<string, string[]>,
  letter: string,
): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  const categories = new Set(Object.values(answers).flatMap((row) => Object.keys(row)));
  for (const category of categories) {
    const seen: Record<string, string[]> = {};
    for (const id of playerIds) {
      const raw = answers[id]?.[category] ?? '';
      const key = normalizeAnswer(raw);
      if (!key || !blitzStartsWithLetter(raw, letter)) continue;
      if ((vetoed[id] ?? []).includes(category)) continue;
      seen[key] = [...(seen[key] ?? []), id];
    }
    for (const ids of Object.values(seen)) {
      if (ids.length !== 1) continue;
      const id = ids[0]!;
      const raw = answers[id]?.[category] ?? '';
      deltas[id] = (deltas[id] ?? 0) + (blitzAlliteration(raw, letter) ? BLITZ_ALLITERATION_POINTS : BLITZ_BASE_POINTS);
    }
  }
  return deltas;
}

export function scoreEmoji(
  playerIds: string[],
  clueGiverId: string,
  title: string,
  guesses: Record<string, { text: string; at: number }>,
  startedAt: number,
): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  const correct = Object.entries(guesses)
    .filter(([, guess]) => fuzzyMatch(guess.text, title))
    .sort((a, b) => a[1].at - b[1].at);
  correct.forEach(([id, guess], index) => {
    const elapsed = Math.max(0, guess.at - startedAt);
    const speed = Math.max(40, 150 - Math.floor(elapsed / 400));
    deltas[id] = index === 0 ? speed + 50 : speed;
    deltas[clueGiverId] = (deltas[clueGiverId] ?? 0) + 40;
  });
  return deltas;
}

export const RANK_POSITION_POINTS = 20;

export function rankMarks(secret: string[], guess: string[]): boolean[] {
  return secret.map((item, index) => item === guess[index]);
}

export function scoreRank(secret: string[], guess: string[]): number {
  return rankMarks(secret, guess).filter(Boolean).length * RANK_POSITION_POINTS;
}

export function scoreRankRound(playerIds: string[], rankerId: string, secret: string[], guesses: Record<string, string[]>): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  let total = 0;
  for (const [id, order] of Object.entries(guesses)) {
    if (id === rankerId) continue;
    const points = scoreRank(secret, order);
    deltas[id] = points;
    total += points;
  }
  deltas[rankerId] = Math.round(total / 2);
  return deltas;
}

export type NightRole = 'wolf' | 'seer' | 'medic' | 'villager';

export function assignNightRoles(playerIds: string[], rng: () => number): Record<string, NightRole> {
  const shuffled = [...playerIds].sort(() => rng() - 0.5);
  const wolfCount = playerIds.length >= 8 ? 2 : 1;
  const roles: Record<string, NightRole> = {};
  shuffled.forEach((id, index) => {
    if (index < wolfCount) roles[id] = 'wolf';
    else if (index === wolfCount) roles[id] = 'seer';
    else if (index === wolfCount + 1) roles[id] = 'medic';
    else roles[id] = 'villager';
  });
  return roles;
}

export function nightWinner(alive: string[], roles: Record<string, NightRole>): 'wolves' | 'village' | null {
  const wolves = alive.filter((id) => roles[id] === 'wolf').length;
  const others = alive.length - wolves;
  if (wolves === 0) return 'village';
  if (wolves >= others) return 'wolves';
  return null;
}

export function scoreNight(playerIds: string[], roles: Record<string, NightRole>, winner: 'wolves' | 'village'): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) {
    const wolf = roles[id] === 'wolf';
    deltas[id] = winner === 'wolves' ? (wolf ? 200 : 0) : wolf ? 0 : 150;
  }
  return deltas;
}

export function majorityVote(votes: Record<string, string>, playerIds: string[]): string | null {
  const counts: Record<string, number> = {};
  for (const id of playerIds) counts[id] = 0;
  for (const target of Object.values(votes)) counts[target] = (counts[target] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  const tied = playerIds.filter((id) => (counts[id] ?? 0) === max && max > 0);
  return tied[0] ?? null;
}
