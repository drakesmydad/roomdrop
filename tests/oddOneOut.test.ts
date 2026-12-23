import { describe, expect, it } from 'vitest';
import {
  assignOddRoles,
  guessesMatch,
  scoreOddRound,
  tallyOddVotes,
} from '../src/games/oddOneOut';
import { mulberry32 } from '../src/rng';
import type { OddTwists } from '../src/types';

const twists: OddTwists = { decoy: true, doubleImposter: false, chaos: false, textClues: true };
const pair = { word: 'Chick-fil-A', decoy: 'Popeyes', category: 'Fast Food' };
const players = ['a', 'b', 'c', 'd'];

describe('Odd One Out', () => {
  it('assigns one imposter and gives crew the secret word', () => {
    const assignment = assignOddRoles(players, pair, twists, mulberry32(7));
    expect(assignment.imposterIds).toHaveLength(1);
    const crew = players.filter((id) => !assignment.imposterIds.includes(id));
    for (const id of crew) {
      expect(assignment.cards[id]?.role).toBe('crew');
      expect(assignment.cards[id]?.display).toBe('Chick-fil-A');
    }
  });

  it('gives the imposter a decoy word when the twist is on', () => {
    const assignment = assignOddRoles(players, pair, twists, mulberry32(3));
    const imposter = assignment.imposterIds[0]!;
    expect(assignment.cards[imposter]?.display).toBe('Popeyes');
    expect(assignment.cards[imposter]?.decoy).toBe(true);
  });

  it('shows the odd-one-out banner when decoy is off', () => {
    const assignment = assignOddRoles(players, pair, { ...twists, decoy: false }, mulberry32(3));
    const imposter = assignment.imposterIds[0]!;
    expect(assignment.cards[imposter]?.display).toBe("YOU'RE THE ODD ONE OUT");
    expect(assignment.cards[imposter]?.category).toBe('Fast Food');
  });

  it('assigns two imposters who do not share a private channel', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    const assignment = assignOddRoles(six, pair, { ...twists, doubleImposter: true }, mulberry32(11));
    expect(assignment.imposterIds).toHaveLength(2);
    for (const id of assignment.imposterIds) {
      expect(assignment.cards[id]?.role).toBe('imposter');
      expect(assignment.cards[id]?.display).toBe('Popeyes');
    }
  });

  it('can run a no-imposter chaos round', () => {
    const assignment = assignOddRoles(players, pair, { ...twists, chaos: true }, mulberry32(1), 0.05);
    expect(assignment.noImposter).toBe(true);
    expect(assignment.imposterIds).toHaveLength(0);
    for (const id of players) {
      expect(assignment.cards[id]?.display).toBe('Chick-fil-A');
    }
  });

  it('tallies votes and flags ties', () => {
    const clear = tallyOddVotes({ a: 'b', b: 'c', c: 'b', d: 'b' }, players);
    expect(clear.eliminatedId).toBe('b');
    expect(clear.tie).toBe(false);

    const tie = tallyOddVotes({ a: 'b', b: 'a', c: 'b', d: 'a' }, players);
    expect(tie.tie).toBe(true);
    expect(tie.eliminatedId).toBeNull();
    expect(tie.tiedIds.sort()).toEqual(['a', 'b']);
  });

  it('lets a caught imposter steal with a correct last guess', () => {
    const assignment = assignOddRoles(players, pair, twists, mulberry32(4));
    const imposter = assignment.imposterIds[0]!;
    const stolen = scoreOddRound({
      assignment,
      eliminatedId: imposter,
      lastGuess: 'chick fil a',
      playerIds: players,
    });
    expect(stolen[imposter]).toBe(150);
    expect(guessesMatch('Chick-fil-A', 'chick fil a')).toBe(true);

    const crewWin = scoreOddRound({
      assignment,
      eliminatedId: imposter,
      lastGuess: 'Popeyes',
      playerIds: players,
    });
    const crew = players.find((id) => id !== imposter)!;
    expect(crewWin[crew]).toBe(100);
    expect(crewWin[imposter]).toBe(0);
  });
});
