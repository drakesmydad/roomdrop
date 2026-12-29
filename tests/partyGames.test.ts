import { describe, expect, it } from 'vitest';
import { FACEOFF_PROMPTS, FOREHEAD_DECKS, CIPHER_WORDS, ONE_CLUE_WORDS } from '../src/games/partyContent';
import { assignHandsRoles, buildCipherKey, cancelledClueIds, faceoffPairs, handsWinner, stemClue } from '../src/games/partyLogic';
import { PremiumRuntime } from '../src/room/premium';
import { mulberry32 } from '../src/rng';
import type { Player } from '../src/types';

function roster(count: number): Player[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index}`,
    name: `P${index}`,
    avatar: '🦊',
    isHost: index === 0,
    isBot: index > 1,
    connected: true,
  }));
}

describe('party games', () => {
  it('ships original content at the requested sizes', () => {
    expect(Object.keys(FOREHEAD_DECKS)).toHaveLength(8);
    expect(Object.values(FOREHEAD_DECKS).every((deck) => deck.length >= 60 && new Set(deck).size === deck.length)).toBe(true);
    expect(FACEOFF_PROMPTS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(FACEOFF_PROMPTS).size).toBe(FACEOFF_PROMPTS.length);
    expect(CIPHER_WORDS.length).toBeGreaterThanOrEqual(400);
    expect(ONE_CLUE_WORDS.length).toBeGreaterThanOrEqual(400);
  });

  it('pairs every face-off prompt with two players and gives each player two prompts', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const pairs = faceoffPairs(ids, mulberry32(2));
    expect(pairs).toHaveLength(4);
    const counts: Record<string, number> = {};
    for (const [left, right] of pairs) {
      expect(left).not.toBe(right);
      counts[left] = (counts[left] ?? 0) + 1;
      counts[right] = (counts[right] ?? 0) + 1;
    }
    expect(Object.values(counts)).toEqual([2, 2, 2, 2]);
  });

  it('cancels matching one-clue words including simple plurals', () => {
    expect(stemClue('Cats')).toBe(stemClue('cat'));
    expect(cancelledClueIds({ a: 'Cats', b: 'cat', c: 'dog' }).sort()).toEqual(['a', 'b']);
  });

  it('builds a 25-word cipher key with one assassin', () => {
    const key = buildCipherKey(CIPHER_WORDS, 'red', mulberry32(4));
    expect(key).toHaveLength(25);
    expect(key.filter((item) => item.color === 'assassin')).toHaveLength(1);
    expect(key.filter((item) => item.color === 'red')).toHaveLength(9);
  });

  it('assigns hidden roles and detects a town win', () => {
    const roles = assignHandsRoles(['a', 'b', 'c', 'd', 'e'], mulberry32(1));
    expect(Object.values(roles).filter((role) => role === 'mafia')).toHaveLength(1);
    expect(handsWinner(['a', 'b'], { a: 'villager', b: 'detective', c: 'mafia' })).toBe('town');
  });

  it('starts each new game and lets a forehead guess score', () => {
    const players = roster(2);
    const runtime = new PremiumRuntime(mulberry32(3), () => false);
    expect(runtime.start('forehead', players)).toBeNull();
    expect(runtime.play?.forehead?.word).toBeTruthy();
    expect(runtime.apply('p0', { kind: 'forehead', action: 'got' }, players, 'p0')).toBeNull();
    expect(runtime.play?.forehead?.got).toBe(1);
  });
});
