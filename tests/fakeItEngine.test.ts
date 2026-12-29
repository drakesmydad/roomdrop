import { describe, expect, it } from 'vitest';
import { fakeRoundCount } from '../src/games/fakeIt';
import { RoomEngine } from '../src/room/engine';
import { mulberry32 } from '../src/rng';
import type { Player } from '../src/types';

function host(): Player {
  return { id: 'host', name: 'Host', avatar: '🦊', isHost: true, isBot: false, connected: true };
}

function started(playerCount = 4) {
  const engine = new RoomEngine({ code: 'FAKE', host: host(), rng: mulberry32(11) });
  engine.apply('host', { type: 'setGame', game: 'fake' });
  while (engine.room.players.length < playerCount) engine.addBot();
  expect(engine.apply('host', { type: 'startRound' })).toBeNull();
  return engine;
}

function fillLies(engine: RoomEngine) {
  for (const player of engine.room.players) {
    expect(engine.apply(player.id, { type: 'submitFake', text: `lie from ${player.name}` })).toBeNull();
  }
}

function voteAll(engine: RoomEngine) {
  const answers = engine.room.fake!.answers!;
  for (const player of engine.room.players) {
    const pick = answers.find((answer) => answer.authorId !== player.id)!;
    expect(engine.apply(player.id, { type: 'submitFakeVote', answerId: pick.id })).toBeNull();
  }
}

describe('Fake It engine', () => {
  it('plays one unique question per player and rotates the featured player', () => {
    expect(fakeRoundCount(5)).toBe(5);
    const engine = started(4);
    const prompts: string[] = [];
    const featured: string[] = [];
    for (let round = 1; round <= 4; round += 1) {
      expect(engine.room.phase).toBe('fake-write');
      expect(engine.room.fake?.round).toBe(round);
      expect(engine.room.fake?.maxRounds).toBe(4);
      expect(engine.room.fake?.prompt.prompt).toBeTruthy();
      prompts.push(engine.room.fake!.prompt.prompt);
      featured.push(engine.room.fake!.featuredId!);
      fillLies(engine);
      expect(engine.room.phase).toBe('fake-vote');
      voteAll(engine);
      expect(engine.room.phase).toBe('fake-reveal');
      expect(engine.apply('host', { type: 'continue' })).toBeNull();
      expect(engine.room.phase).toBe('fake-score');
      expect(engine.apply('host', { type: 'continue' })).toBeNull();
    }
    expect(new Set(prompts).size).toBe(4);
    expect(featured).toEqual(engine.room.players.map((player) => player.id));
    expect(engine.room.phase).toBe('lobby');
  });

  it('blocks voting for your own lie and waits for every vote', () => {
    const engine = started(3);
    fillLies(engine);
    const own = engine.room.fake!.answers!.find((answer) => answer.authorId === 'host')!;
    const other = engine.room.fake!.answers!.find((answer) => answer.authorId !== 'host')!;
    expect(engine.apply('host', { type: 'submitFakeVote', answerId: own.id })).toBe('You cannot vote for yourself');
    expect(engine.apply('host', { type: 'submitFakeVote', answerId: other.id })).toBeNull();
    expect(engine.room.phase).toBe('fake-vote');
    expect(engine.room.fake?.votedIds).toEqual(['host']);
    expect(engine.apply('host', { type: 'submitFakeVote', answerId: other.id })).toBe('Vote already locked');
  });

  it('reveals when the vote timer ends even if someone has not voted', () => {
    const engine = started(3);
    fillLies(engine);
    const pick = engine.room.fake!.answers!.find((answer) => answer.authorId !== 'host')!;
    engine.apply('host', { type: 'submitFakeVote', answerId: pick.id });
    engine.room.fake!.timerEndsAt = Date.now() - 1;
    expect(engine.tickBots()).toBe(true);
    expect(engine.room.phase).toBe('fake-reveal');
  });

  it('auto-fills missing lies when the write timer ends', () => {
    const engine = started(3);
    engine.apply('host', { type: 'submitFake', text: 'a marching band of raccoons' });
    engine.room.fake!.timerEndsAt = Date.now() - 1;
    expect(engine.tickBots()).toBe(true);
    expect(engine.room.phase).toBe('fake-vote');
    expect(engine.room.fake?.answers?.length).toBeGreaterThanOrEqual(3);
  });
});
