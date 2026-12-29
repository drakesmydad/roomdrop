import { describe, expect, it } from 'vitest';
import { buildFakeBallot, canVoteFake, fakeRoundCount, scoreFakeRound } from '../src/games/fakeIt';
import { mulberry32 } from '../src/rng';

const prompt = {
  kind: 'trivia' as const,
  prompt: 'Talkeetna elected a ____ as mayor.',
  answer: 'cat',
};

describe('Fake It', () => {
  it('shuffles player lies with the real answer', () => {
    const ballot = buildFakeBallot(prompt, { a: 'moose', b: 'dj', c: 'plant' }, mulberry32(9));
    expect(ballot).toHaveLength(4);
    expect(ballot.some((answer) => answer.isTruth && answer.text === 'cat')).toBe(true);
    const ids = ballot.map((answer) => answer.id);
    expect(new Set(ids).size).toBe(4);
  });

  it('prevents voting for your own lie', () => {
    const ballot = buildFakeBallot(prompt, { a: 'moose', b: 'dj' }, mulberry32(2));
    const own = ballot.find((answer) => answer.authorId === 'a')!;
    const other = ballot.find((answer) => answer.authorId === 'b')!;
    expect(canVoteFake('a', own)).toBe(false);
    expect(canVoteFake('a', other)).toBe(true);
  });

  it('defaults to one round per player', () => {
    expect(fakeRoundCount(5)).toBe(5);
    expect(fakeRoundCount(3)).toBe(3);
  });

  it('scores fools at +100 and truth spots at +150', () => {
    const answers = [
      { id: 'ans_a', authorId: 'a', text: 'moose', isTruth: false },
      { id: 'ans_b', authorId: 'b', text: 'dj', isTruth: false },
      { id: 'ans_truth', authorId: null, text: 'cat', isTruth: true },
    ];
    const result = scoreFakeRound(answers, { a: 'ans_truth', b: 'ans_a', c: 'ans_a' }, ['a', 'b', 'c'], 'trivia');
    expect(result.deltas.a).toBe(150 + 200);
    expect(result.deltas.b).toBe(0);
    expect(result.truthSpotters).toEqual(['a']);
    expect(result.fools).toHaveLength(2);
  });
});
