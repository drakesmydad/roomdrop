import { describe, expect, it } from 'vitest';
import {
  RANK_POSITION_POINTS,
  assignNightRoles,
  assignSpy,
  dialZone,
  nightWinner,
  rankMarks,
  scoreBlitz,
  scoreDial,
  rankGuesstimates,
  scoreGuesstimate,
  scoreHerd,
  scoreNight,
  scoreRank,
  scoreSpyRound,
} from '../src/games/premiumLogic';
import { fuzzyMatch, normalizeAnswer } from '../src/games/normalize';
import { BLITZ_CATEGORIES, DIAL_CARDS, EMOJI_TITLES, GUESS_QUESTIONS, HERD_PROMPTS, RANK_LISTS, SKETCH_PROMPTS, SPY_LOCATIONS } from '../src/games/content';
import { mulberry32 } from '../src/rng';

describe('premium games', () => {
  it('assigns one spy, a shared location, and a role from that location', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const assigned = assignSpy(ids, SPY_LOCATIONS, mulberry32(3));
    const place = SPY_LOCATIONS.find((item) => item.name === assigned.location);
    expect(ids).toContain(assigned.spyId);
    expect(place).toBeTruthy();
    expect(assigned.roles[assigned.spyId]).toBe('Spy');
    for (const id of ids) {
      if (id === assigned.spyId) continue;
      expect(place!.roles).toContain(assigned.roles[id]);
    }
  });

  it('scores Spy Hunt the Spyfall way', () => {
    expect(scoreSpyRound(['a', 'b', 'c'], 'c', { kind: 'spy-caught', accuserId: 'a' })).toEqual({ a: 2, b: 1, c: 0 });
    expect(scoreSpyRound(['a', 'b', 'c'], 'c', { kind: 'innocent-convicted' }).c).toBe(4);
    expect(scoreSpyRound(['a', 'b', 'c'], 'c', { kind: 'spy-survived' }).c).toBe(2);
    expect(scoreSpyRound(['a', 'b', 'c'], 'c', { kind: 'spy-guess', correct: true }).c).toBe(4);
    expect(scoreSpyRound(['a', 'b', 'c'], 'c', { kind: 'spy-guess', correct: false })).toEqual({ a: 1, b: 1, c: 0 });
  });

  it('scores dial zones by closeness', () => {
    expect(dialZone(50, 52).zone).toBe('bullseye');
    expect(dialZone(50, 58).zone).toBe('close');
    expect(dialZone(50, 68).zone).toBe('near');
    expect(dialZone(10, 80).points).toBe(0);
    const deltas = scoreDial(['a', 'b', 'c'], 'a', 50, { b: 50, c: 90 });
    expect(deltas.b).toBe(100);
    expect(deltas.a).toBeGreaterThan(0);
  });

  it('normalizes herd answers and applies pink cow', () => {
    expect(normalizeAnswer('Eggs')).toBe(normalizeAnswer('egg'));
    const result = scoreHerd({ a: 'Eggs', b: 'egg', c: 'toast' }, true);
    expect(result.deltas.a).toBe(100);
    expect(result.deltas.c).toBe(-25);
  });

  it('ranks guesstimates from closest to furthest', () => {
    expect(rankGuesstimates(100, { a: 90, b: 140, c: 100 })).toEqual([
      { id: 'c', guess: 100, off: 0 },
      { id: 'a', guess: 90, off: 10 },
      { id: 'b', guess: 140, off: 40 },
    ]);
  });

  it('scores closest guesstimate and correct bets', () => {
    const deltas = scoreGuesstimate(['a', 'b', 'c'], 10, { a: 10, b: 20, c: 14 }, { a: 'a', b: 'a', c: 'b' });
    expect(deltas.a).toBe(150);
    expect(deltas.b).toBe(50);
    expect(deltas.c).toBe(0);
  });

  it('zeros duplicate blitz answers and requires the round letter', () => {
    const deltas = scoreBlitz(
      ['a', 'b'],
      { a: { Fruit: 'Apple' }, b: { Fruit: 'apple' } },
      {},
      'A',
    );
    expect(deltas.a).toBe(0);
    expect(deltas.b).toBe(0);
    const unique = scoreBlitz(['a', 'b'], { a: { Fruit: 'Apple' }, b: { Fruit: 'Apricot' } }, {}, 'A');
    expect(unique.a).toBe(100);
    expect(unique.b).toBe(100);
    const wrongLetter = scoreBlitz(['a'], { a: { Fruit: 'Banana' } }, {}, 'A');
    expect(wrongLetter.a).toBe(0);
  });

  it('doubles strict alliteration and keeps mixed phrases at normal points', () => {
    const deltas = scoreBlitz(
      ['a', 'b'],
      { a: { Food: 'Big Bear Bowl' }, b: { Food: 'Big Apple' } },
      {},
      'B',
    );
    expect(deltas.a).toBe(200);
    expect(deltas.b).toBe(100);
  });

  it('lets the host throw out an answer and restore it', () => {
    const answers = { a: { Fruit: 'Apple' }, b: { Fruit: 'Apricot' } };
    const thrown = scoreBlitz(['a', 'b'], answers, { a: ['Fruit'] }, 'A');
    expect(thrown.a).toBe(0);
    expect(thrown.b).toBe(100);
    const restored = scoreBlitz(['a', 'b'], answers, { a: [] }, 'A');
    expect(restored.a).toBe(100);
  });

  it('fuzzy matches emoji guesses', () => {
    expect(fuzzyMatch('lion king', 'The Lion King')).toBe(true);
    expect(fuzzyMatch('finding nemo', 'Finding Nemo')).toBe(true);
    expect(fuzzyMatch('banana', 'Frozen')).toBe(false);
  });

  it('scores exact rank positions', () => {
    expect(scoreRank(['a', 'b', 'c'], ['a', 'c', 'b'])).toBe(20);
    expect(scoreRank(['a', 'b', 'c'], ['a', 'b', 'c'])).toBe(60);
  });

  it('marks each rank position and matches the score', () => {
    const secret = ['Pepperoni', 'Mushroom', 'Pineapple', 'Sausage', 'Olive'];
    const guess = ['Pepperoni', 'Olive', 'Pineapple', 'Mushroom', 'Sausage'];
    const marks = rankMarks(secret, guess);
    expect(marks).toEqual([true, false, true, false, false]);
    expect(scoreRank(secret, guess)).toBe(marks.filter(Boolean).length * RANK_POSITION_POINTS);
    expect(scoreRank(secret, guess)).toBe(40);
  });

  it('assigns night roles and detects winners', () => {
    const roles = assignNightRoles(['a', 'b', 'c', 'd', 'e'], mulberry32(8));
    expect(Object.values(roles).filter((role) => role === 'wolf')).toHaveLength(1);
    expect(Object.values(roles)).toContain('seer');
    expect(Object.values(roles)).toContain('medic');
    expect(nightWinner(['a', 'b', 'c'], { a: 'wolf', b: 'villager', c: 'villager' })).toBeNull();
    expect(nightWinner(['b', 'c'], { a: 'wolf', b: 'villager', c: 'seer' })).toBe('village');
    expect(nightWinner(['a', 'b'], { a: 'wolf', b: 'villager', c: 'seer' })).toBe('wolves');
    const deltas = scoreNight(['a', 'b'], { a: 'wolf', b: 'villager' }, 'village');
    expect(deltas.b).toBe(150);
    expect(deltas.a).toBe(0);
  });

  it('ships enough original content', () => {
    expect(SPY_LOCATIONS.length).toBeGreaterThanOrEqual(24);
    expect(SPY_LOCATIONS.every((item) => item.roles.length >= 8)).toBe(true);
    expect(new Set(SPY_LOCATIONS.map((item) => item.name)).size).toBe(SPY_LOCATIONS.length);
    expect(SKETCH_PROMPTS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(SKETCH_PROMPTS).size).toBe(SKETCH_PROMPTS.length);
    expect(DIAL_CARDS.length).toBeGreaterThanOrEqual(30);
    expect(HERD_PROMPTS.length).toBeGreaterThanOrEqual(30);
    expect(GUESS_QUESTIONS.length).toBeGreaterThanOrEqual(25);
    expect(BLITZ_CATEGORIES.length).toBeGreaterThanOrEqual(40);
    expect(EMOJI_TITLES.length).toBeGreaterThanOrEqual(40);
    expect(RANK_LISTS.length).toBeGreaterThanOrEqual(25);
  });
});
