import { fuzzyMatch } from './normalize';
import type { OddAssignment, OddRoleCard, OddScoreInput, OddTwists, QuestionPair, VoteTally } from '../types';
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
  return fuzzyMatch(guess, secret);
}

export function assignOddRoles(
  playerIds: string[],
  pair: QuestionPair,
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
    cards[playerId] = {
      playerId,
      role: isImposter ? 'imposter' : 'crew',
      display: isImposter ? pair.imposterQuestion : pair.question,
      category: pair.category,
      decoy: isImposter,
      noImposter,
    };
  }

  return {
    realQuestion: pair.question,
    imposterQuestion: pair.imposterQuestion,
    category: pair.category,
    noImposter,
    imposterIds,
    cards,
  };
}

export function pickQuestionPair(pairs: QuestionPair[], usedKeys: string[], rng: Rng): QuestionPair {
  const unused = pairs.filter((pair) => !usedKeys.includes(`odd:${pair.question}`));
  const pool = unused.length > 0 ? unused : pairs;
  if (pool.length === 0) {
    return {
      question: "What's your favorite snack?",
      imposterQuestion: "What's a snack you have not eaten in years?",
      category: 'Food',
    };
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
    for (const id of crewIds) deltas[id] = 100;
    if (lastGuess && guessesMatch(lastGuess, assignment.realQuestion)) {
      for (const id of assignment.imposterIds) deltas[id] = 50;
    }
    return deltas;
  }

  for (const id of assignment.imposterIds) deltas[id] = 200;
  return deltas;
}

export function didSteal(assignment: OddAssignment, eliminatedId: string | null, lastGuess: string | null): boolean {
  if (assignment.noImposter) return false;
  if (!eliminatedId || !assignment.imposterIds.includes(eliminatedId)) return false;
  return Boolean(lastGuess && guessesMatch(lastGuess, assignment.realQuestion));
}
