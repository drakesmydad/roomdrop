import type { OddAssignment, OddRoleCard, OddScoreInput, OddTwists, VoteTally, WordPair } from '../types';
import { pickOne, shuffle, type Rng } from '../rng';

export const CHAOS_CHANCE = 0.1;

export function normalizeGuess(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function guessesMatch(guess: string, secret: string): boolean {
  return normalizeGuess(guess) === normalizeGuess(secret) && normalizeGuess(secret).length > 0;
}

export function assignOddRoles(
  playerIds: string[],
  pair: WordPair,
  twists: OddTwists,
  rng: Rng,
  chaosRoll = rng(),
): OddAssignment {
  if (playerIds.length < 3) {
    throw new Error('Odd One Out needs at least 3 players');
  }

  const noImposter = Boolean(twists.chaos && chaosRoll < CHAOS_CHANCE);
  const wantDouble = Boolean(twists.doubleImposter && playerIds.length >= 6 && !noImposter);
  const imposterCount = noImposter ? 0 : wantDouble ? 2 : 1;
  const shuffled = shuffle(playerIds, rng);
  const imposterIds = shuffled.slice(0, imposterCount);
  const cards: Record<string, OddRoleCard> = {};

  for (const playerId of playerIds) {
    const isImposter = imposterIds.includes(playerId);
    if (!isImposter || noImposter) {
      cards[playerId] = {
        playerId,
        role: 'crew',
        display: pair.word,
        category: pair.category,
        decoy: false,
        noImposter,
      };
      continue;
    }

    if (twists.decoy) {
      cards[playerId] = {
        playerId,
        role: 'imposter',
        display: pair.decoy,
        category: pair.category,
        decoy: true,
        noImposter: false,
      };
    } else {
      cards[playerId] = {
        playerId,
        role: 'imposter',
        display: "YOU'RE THE ODD ONE OUT",
        category: pair.category,
        decoy: false,
        noImposter: false,
      };
    }
  }

  return {
    secretWord: pair.word,
    decoyWord: pair.decoy,
    category: pair.category,
    noImposter,
    imposterIds,
    cards,
  };
}

export function pickWordPair(pairs: WordPair[], usedKeys: string[], rng: Rng): WordPair {
  const unused = pairs.filter((pair) => !usedKeys.includes(`odd:${pair.word}`));
  const pool = unused.length > 0 ? unused : pairs;
  if (pool.length === 0) {
    return { word: 'Mystery', decoy: 'Secret', category: 'Wildcard' };
  }
  return pickOne(pool, rng);
}

export function tallyOddVotes(votes: Record<string, string>, playerIds: string[]): VoteTally {
  const counts: Record<string, number> = {};
  for (const id of playerIds) counts[id] = 0;
  for (const target of Object.values(votes)) {
    if (counts[target] === undefined) counts[target] = 0;
    counts[target] += 1;
  }
  const max = Math.max(0, ...Object.values(counts));
  const tiedIds = playerIds.filter((id) => (counts[id] ?? 0) === max && max > 0);
  const tie = tiedIds.length !== 1;
  return {
    counts,
    eliminatedId: tie ? null : (tiedIds[0] ?? null),
    tie,
    tiedIds: tie ? tiedIds : [],
  };
}

export function scoreOddRound(input: OddScoreInput): Record<string, number> {
  const deltas: Record<string, number> = {};
  for (const id of input.playerIds) deltas[id] = 0;

  const { assignment, eliminatedId, lastGuess } = input;
  const crewIds = input.playerIds.filter((id) => !assignment.imposterIds.includes(id));

  if (assignment.noImposter) {
    if (!eliminatedId) {
      for (const id of input.playerIds) deltas[id] = 50;
    }
    return deltas;
  }

  const caught = Boolean(eliminatedId && assignment.imposterIds.includes(eliminatedId));
  if (caught) {
    const steal = Boolean(lastGuess && guessesMatch(lastGuess, assignment.secretWord));
    if (steal) {
      for (const id of assignment.imposterIds) deltas[id] = 150;
      return deltas;
    }
    for (const id of crewIds) deltas[id] = 100;
    return deltas;
  }

  for (const id of assignment.imposterIds) deltas[id] = 200;
  return deltas;
}

export function didSteal(assignment: OddAssignment, eliminatedId: string | null, lastGuess: string | null): boolean {
  if (assignment.noImposter) return false;
  if (!eliminatedId || !assignment.imposterIds.includes(eliminatedId)) return false;
  return Boolean(lastGuess && guessesMatch(lastGuess, assignment.secretWord));
}
