import { describe, expect, it } from 'vitest';
import { TurnRotation } from '../src/games/rotation';
import { mulberry32 } from '../src/rng';

describe('TurnRotation', () => {
  it('gives each of N players exactly one turn per cycle', () => {
    const players = ['a', 'b', 'c', 'd'];
    const rotation = new TurnRotation();
    const rng = mulberry32(11);
    const first = players.map(() => rotation.next(players, rng));
    expect(new Set(first).size).toBe(players.length);
    const second = players.map(() => rotation.next(players, rng));
    expect(new Set(second).size).toBe(players.length);
  });

  it('does not start a new cycle with the last player of the previous cycle', () => {
    const players = ['a', 'b', 'c', 'd'];
    for (let seed = 1; seed <= 40; seed += 1) {
      const rotation = new TurnRotation();
      const rng = mulberry32(seed);
      let last = '';
      for (let i = 0; i < players.length; i += 1) last = rotation.next(players, rng);
      const next = rotation.next(players, rng);
      expect(next).not.toBe(last);
    }
  });

  it('adds joiners to the remaining queue and skips players who leave', () => {
    const rotation = new TurnRotation();
    const rng = mulberry32(5);
    const start = ['a', 'b', 'c'];
    const first = rotation.next(start, rng);
    const withJoin = [...start, 'd'];
    const rest: string[] = [];
    for (let i = 0; i < 3; i += 1) rest.push(rotation.next(withJoin, rng));
    expect(new Set([first, ...rest]).size).toBe(4);

    const rotation2 = new TurnRotation();
    const rng2 = mulberry32(9);
    const picked = rotation2.next(['a', 'b', 'c'], rng2);
    const remainingPlayers = ['a', 'b', 'c'].filter((id) => id !== picked);
    const next = rotation2.next(remainingPlayers, rng2);
    expect(remainingPlayers).toContain(next);
    expect(next).not.toBe(picked);
  });
});
