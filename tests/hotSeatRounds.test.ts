import { describe, expect, it } from 'vitest';
import { RoomEngine } from '../src/room/engine';
import { mulberry32 } from '../src/rng';

function started() {
  const engine = new RoomEngine({
    code: 'HOT5',
    host: { id: 'host', name: 'Host', avatar: '🦊', isHost: true, isBot: false, connected: true },
    rng: mulberry32(6),
  });
  engine.apply('host', { type: 'setGame', game: 'hot' });
  engine.apply('host', { type: 'setHotSeatQuestions', count: 3 });
  engine.addBot();
  engine.addBot();
  expect(engine.apply('host', { type: 'startRound' })).toBeNull();
  return engine;
}

function finishQuestion(engine: RoomEngine) {
  const ids = engine.room.players.map((player) => player.id);
  for (const id of ids) {
    const target = ids.find((other) => other !== id)!;
    expect(engine.apply(id, { type: 'submitHotVote', targetId: target })).toBeNull();
  }
  expect(engine.room.phase).toBe('hot-reveal');
  expect(engine.apply('host', { type: 'continue' })).toBeNull();
  const winner = engine.room.hot!.winnerId!;
  const guess = ids.find((id) => id !== winner)!;
  expect(engine.apply(winner, { type: 'submitHotGuess', targetId: guess })).toBeNull();
  expect(engine.room.phase).toBe('hot-score');
}

describe('Hot Seat rounds', () => {
  it('asks several unique questions before rotating the seat', () => {
    const engine = started();
    const prompts: string[] = [];
    const firstSeat = engine.room.hot!.seatId;
    expect(engine.room.hot!.questionsPerSeat).toBe(3);
    for (let question = 1; question <= 3; question += 1) {
      expect(engine.room.hot!.question).toBe(question);
      expect(engine.room.hot!.seatId).toBe(firstSeat);
      prompts.push(engine.room.hot!.prompt);
      finishQuestion(engine);
      expect(engine.apply('host', { type: 'continue' })).toBeNull();
    }
    expect(new Set(prompts).size).toBe(3);
    expect(engine.room.phase).toBe('hot-vote');
    expect(engine.room.hot!.seatId).not.toBe(firstSeat);
    expect(engine.room.hot!.question).toBe(1);
    expect(engine.room.hot!.recap).toBeUndefined();
  });
});
