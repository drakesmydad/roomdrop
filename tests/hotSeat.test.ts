import { describe, expect, it } from 'vitest';
import { HOT_GUESS_BONUS, HOT_WIN_POINTS, scoreHotRound, tallyHotVotes } from '../src/games/hotSeat';

describe('Hot Seat', () => {
  it('tallies secret votes, percentages, and a winner', () => {
    const tally = tallyHotVotes({ a: 'b', b: 'c', c: 'b', d: 'b' }, ['a', 'b', 'c', 'd']);
    expect(tally.winnerId).toBe('b');
    expect(tally.counts.b).toBe(3);
    expect(tally.percentages.b).toBe(75);
    expect(tally.totalVotes).toBe(4);
  });

  it('awards the winner and a correct voter guess bonus', () => {
    const votes = { a: 'b', c: 'b', d: 'a' };
    const miss = scoreHotRound(['a', 'b', 'c', 'd'], 'b', 'd', votes);
    expect(miss.guessCorrect).toBe(false);
    expect(miss.deltas.b).toBe(HOT_WIN_POINTS);

    const hit = scoreHotRound(['a', 'b', 'c', 'd'], 'b', 'a', votes);
    expect(hit.guessCorrect).toBe(true);
    expect(hit.deltas.b).toBe(HOT_WIN_POINTS + HOT_GUESS_BONUS);
  });
});
