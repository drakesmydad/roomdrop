import type { FakeAnswer, FakePrompt, FakeScoreResult } from '../types';
import { shuffle, type Rng } from '../rng';

export function normalizeAnswer(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function answersClash(a: string, b: string): boolean {
  return normalizeAnswer(a).toLowerCase() === normalizeAnswer(b).toLowerCase();
}

export function buildFakeBallot(
  prompt: FakePrompt,
  submissions: Record<string, string>,
  rng: Rng,
): FakeAnswer[] {
  const answers: FakeAnswer[] = Object.entries(submissions).map(([authorId, text]) => ({
    id: `ans_${authorId}`,
    authorId,
    text: normalizeAnswer(text),
    isTruth: false,
  }));

  if (prompt.kind === 'trivia' && prompt.answer) {
    answers.push({
      id: 'ans_truth',
      authorId: null,
      text: prompt.answer,
      isTruth: true,
    });
  }

  return shuffle(answers, rng);
}

export function canVoteFake(voterId: string, answer: FakeAnswer): boolean {
  return answer.authorId !== voterId;
}

export function scoreFakeRound(
  answers: FakeAnswer[],
  votes: Record<string, string>,
  playerIds: string[],
  kind: FakePrompt['kind'],
): FakeScoreResult {
  const deltas: Record<string, number> = {};
  for (const id of playerIds) deltas[id] = 0;
  const byId = new Map(answers.map((answer) => [answer.id, answer]));
  const fools: Array<{ voterId: string; authorId: string }> = [];
  const truthSpotters: string[] = [];

  for (const [voterId, answerId] of Object.entries(votes)) {
    const answer = byId.get(answerId);
    if (!answer) continue;
    if (!canVoteFake(voterId, answer)) continue;

    if (kind === 'trivia') {
      if (answer.isTruth) {
        deltas[voterId] = (deltas[voterId] ?? 0) + 150;
        truthSpotters.push(voterId);
      } else if (answer.authorId) {
        deltas[answer.authorId] = (deltas[answer.authorId] ?? 0) + 100;
        fools.push({ voterId, authorId: answer.authorId });
      }
    } else if (answer.authorId) {
      deltas[answer.authorId] = (deltas[answer.authorId] ?? 0) + 100;
      fools.push({ voterId, authorId: answer.authorId });
    }
  }

  return { deltas, fools, truthSpotters };
}

export function fakeRoundCount(playerCount: number): number {
  return Math.max(1, playerCount);
}

export function pickLie(prompt: FakePrompt, used: string[], rng: Rng): string {
  const pool = (prompt.lies ?? []).filter((lie) => !used.some((item) => answersClash(item, lie)));
  if (pool.length === 0) {
    const fallback = ['a haunted Roomba', 'three raccoons in a trench coat', 'the concept of Tuesday', 'my group chat'];
    return fallback[Math.floor(rng() * fallback.length)] ?? 'a mystery meatball';
  }
  return pool[Math.floor(rng() * pool.length)] ?? pool[0]!;
}
