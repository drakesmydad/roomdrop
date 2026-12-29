import { describe, expect, it } from 'vitest';
import { HOT_GUESS_BONUS, HOT_WIN_POINTS, canHotVote, scoreHotRound, tallyHotVotes } from '../src/games/hotSeat';
import { RoomEngine } from '../src/room/engine';
import { mulberry32 } from '../src/rng';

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

  it('rejects a self-vote', () => {
    expect(canHotVote('a', 'a', ['a', 'b', 'c'])).toBe(false);
    expect(canHotVote('a', 'b', ['a', 'b', 'c'])).toBe(true);

    const engine = new RoomEngine({
      code: 'HOT1',
      host: { id: 'host', name: 'Host', avatar: '🦊', isHost: true, isBot: false, connected: true },
      rng: mulberry32(4),
    });
    engine.apply('host', { type: 'setGame', game: 'hot' });
    engine.addBot();
    engine.addBot();
    expect(engine.apply('host', { type: 'startRound' })).toBeNull();
    expect(engine.room.phase).toBe('hot-vote');
    expect(engine.apply('host', { type: 'submitHotVote', targetId: 'host' })).toBe('You cannot vote for yourself');
    const other = engine.room.players.find((player) => player.id !== 'host')!;
    expect(engine.apply('host', { type: 'submitHotVote', targetId: other.id })).toBeNull();
    expect(engine.room.hot?.votes.host).toBe(other.id);
  });
});
