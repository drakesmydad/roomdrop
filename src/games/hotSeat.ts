import type { HotTally } from '../types';

export const HOT_WIN_POINTS = 100;
export const HOT_GUESS_BONUS = 150;

export function tallyHotVotes(votes: Record<string, string>, playerIds: string[]): HotTally {
  const counts: Record<string, number> = {};
  for (const id of playerIds) counts[id] = 0;
  let totalVotes = 0;
  for (const target of Object.values(votes)) {
    if (counts[target] === undefined) counts[target] = 0;
    counts[target] += 1;
    totalVotes += 1;
  }

  const percentages: Record<string, number> = {};
  for (const id of playerIds) {
    percentages[id] = totalVotes === 0 ? 0 : Math.round(((counts[id] ?? 0) / totalVotes) * 100);
  }

  const max = Math.max(0, ...playerIds.map((id) => counts[id] ?? 0));
  const tiedIds = playerIds.filter((id) => (counts[id] ?? 0) === max && max > 0);
  const tie = tiedIds.length !== 1;
  return {
    counts,
    percentages,
    winnerId: tiedIds.length === 0 ? null : (tiedIds[0] ?? null),
    tie,
    tiedIds,
    totalVotes,
  };
}

export function votersFor(winnerId: string, votes: Record<string, string>): string[] {
  return Object.entries(votes)
    .filter(([, target]) => target === winnerId)
    .map(([voterId]) => voterId);
}

export function scoreHotRound(
  playerIds: string[],
  winnerId: string | null,
  guessId: string | null,
  votes: Record<string, string>,
): { deltas: Record<string, number>; guessCorrect: boolean } {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  if (!winnerId) return { deltas, guessCorrect: false };

  deltas[winnerId] = HOT_WIN_POINTS;
  const guessCorrect = Boolean(guessId && votes[guessId] === winnerId);
  if (guessCorrect) {
    deltas[winnerId] = (deltas[winnerId] ?? 0) + HOT_GUESS_BONUS;
  }
  return { deltas, guessCorrect };
}

export function canHotVote(voterId: string, targetId: string, playerIds: string[]): boolean {
  return voterId !== targetId && playerIds.includes(targetId) && playerIds.includes(voterId);
}
