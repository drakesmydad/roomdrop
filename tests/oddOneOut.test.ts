import { describe, expect, it } from 'vitest';
import { assignOddRoles, guessesMatch, scoreOddRound, tallyOddVotes } from '../src/games/oddOneOut';
import { STARTER_PACKS } from '../src/packs/data';
import { mulberry32 } from '../src/rng';
import type { OddTwists } from '../src/types';

const twists: OddTwists = { doubleImposter: false, chaos: false };
const pair = {
  question: "What's your favorite food?",
  imposterQuestion: "What's a food you have not eaten in over a year?",
  category: 'Food',
};
const players = ['a', 'b', 'c', 'd'];

describe('Odd One Out', () => {
  it('gives crew the real question and the imposter the twisted question', () => {
    const assignment = assignOddRoles(players, pair, twists, mulberry32(7));
    expect(assignment.imposterIds).toHaveLength(1);
    const crew = players.filter((id) => !assignment.imposterIds.includes(id));
    for (const id of crew) {
      expect(assignment.cards[id]?.role).toBe('crew');
      expect(assignment.cards[id]?.display).toBe(pair.question);
    }
    const imposter = assignment.imposterIds[0]!;
    expect(assignment.cards[imposter]?.display).toBe(pair.imposterQuestion);
  });

  it('assigns two imposters who both see the twisted question', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    const assignment = assignOddRoles(six, pair, { ...twists, doubleImposter: true }, mulberry32(11));
    expect(assignment.imposterIds).toHaveLength(2);
    for (const id of assignment.imposterIds) {
      expect(assignment.cards[id]?.display).toBe(pair.imposterQuestion);
    }
  });

  it('can run a no-imposter chaos round where everyone sees the real question', () => {
    const assignment = assignOddRoles(players, pair, { ...twists, chaos: true }, mulberry32(1), 0.05);
    expect(assignment.noImposter).toBe(true);
    expect(assignment.imposterIds).toHaveLength(0);
    for (const id of players) {
      expect(assignment.cards[id]?.display).toBe(pair.question);
    }
  });

  it('tallies votes and flags ties', () => {
    const clear = tallyOddVotes({ a: 'b', b: 'c', c: 'b', d: 'b' }, players);
    expect(clear.eliminatedId).toBe('b');
    expect(clear.tie).toBe(false);

    const tie = tallyOddVotes({ a: 'b', b: 'a', c: 'b', d: 'a' }, players);
    expect(tie.tie).toBe(true);
    expect(tie.eliminatedId).toBeNull();
  });

  it('gives a caught imposter bonus points for naming the real question', () => {
    const assignment = assignOddRoles(players, pair, twists, mulberry32(4));
    const imposter = assignment.imposterIds[0]!;
    const bonus = scoreOddRound({
      assignment,
      eliminatedId: imposter,
      lastGuess: "what's your favorite food",
      playerIds: players,
    });
    const crew = players.find((id) => id !== imposter)!;
    expect(bonus[crew]).toBe(100);
    expect(bonus[imposter]).toBe(50);
    expect(guessesMatch("What's your favorite food?", 'whats your favorite food')).toBe(true);

    const miss = scoreOddRound({
      assignment,
      eliminatedId: imposter,
      lastGuess: pair.imposterQuestion,
      playerIds: players,
    });
    expect(miss[imposter]).toBe(0);
  });

  it('ships at least 60 distinct question pairs', () => {
    const pairs = STARTER_PACKS.flatMap((pack) => pack.odd);
    expect(pairs.length).toBeGreaterThanOrEqual(60);
    for (const item of pairs) {
      expect(item.question.trim().length).toBeGreaterThan(8);
      expect(item.imposterQuestion.trim().length).toBeGreaterThan(8);
      expect(item.question).not.toBe(item.imposterQuestion);
    }
    const adult = STARTER_PACKS.find((pack) => pack.id === 'afterdark');
    expect(adult?.adult).toBe(true);
    expect(adult?.odd.some((item) => item.category === 'Dating')).toBe(true);
  });
});
