import { describe, expect, it } from 'vitest';
import { spyAskTargets } from '../src/games/premiumLogic';
import { PremiumRuntime } from '../src/room/premium';
import { mulberry32 } from '../src/rng';
import type { Player } from '../src/types';

function players(): Player[] {
  return [
    { id: 'host', name: 'Host', avatar: '🦊', isHost: true, isBot: false, connected: true },
    { id: 'guest', name: 'Guest', avatar: '🐼', isHost: false, isBot: false, connected: true },
    { id: 'bot', name: 'Bot', avatar: '🤖', isHost: false, isBot: true, connected: true },
  ];
}

function started(seed = 4) {
  const runtime = new PremiumRuntime(mulberry32(seed), () => false);
  const roster = players();
  runtime.start('spy', roster, { spyTimerSec: 480, hostId: 'host' });
  return { runtime, roster };
}

describe('spy hunt', () => {
  it('blocks asking back the person who just asked you', () => {
    expect(spyAskTargets(['a', 'b', 'c'], 'b', 'a')).toEqual(['c']);
    const { runtime, roster } = started();
    const asker = runtime.play!.spy!.askerId!;
    const target = roster.find((player) => player.id !== asker)!.id;
    expect(runtime.apply(asker, { kind: 'spyAsk', to: target }, roster, 'host')).toBeNull();
    expect(runtime.apply(target, { kind: 'spyAnswered' }, roster, 'host')).toBeNull();
    expect(runtime.play!.spy!.askerId).toBe(target);
    expect(runtime.apply(target, { kind: 'spyAsk', to: asker }, roster, 'host')).toBe('You cannot ask that player');
    const other = roster.find((player) => player.id !== target && player.id !== asker)!.id;
    expect(runtime.apply(target, { kind: 'spyAsk', to: other }, roster, 'host')).toBeNull();
  });

  it('requires a unanimous accusation and resumes the timer when the vote fails', () => {
    const { runtime, roster } = started();
    const ends = runtime.play!.timerEndsAt!;
    expect(runtime.apply('host', { kind: 'spyAccuse', targetId: 'guest' }, roster, 'host')).toBeNull();
    expect(runtime.play!.phase).toBe('spy-accuse');
    expect(runtime.play!.timerEndsAt).toBeUndefined();
    expect(runtime.apply('guest', { kind: 'spyVote', yes: true }, roster, 'host')).toBe('The accused player does not vote');
    expect(runtime.apply('host', { kind: 'spyVote', yes: true }, roster, 'host')).toBeNull();
    expect(runtime.apply('bot', { kind: 'spyVote', yes: false }, roster, 'host')).toBeNull();
    expect(runtime.play!.phase).toBe('spy-talk');
    expect(runtime.play!.timerEndsAt).toBeGreaterThan(Date.now());
    expect(runtime.play!.timerEndsAt!).toBeLessThanOrEqual(ends + 50);
    expect(runtime.apply('host', { kind: 'spyAccuse', targetId: 'bot' }, roster, 'host')).toBe('You already accused someone this round');
  });

  it('ends the round when an accusation is unanimous', () => {
    const { runtime, roster } = started();
    const spyId = runtime.secrets.spyId!;
    const suspect = spyId;
    const accuser = roster.find((player) => player.id !== suspect)!.id;
    runtime.apply(accuser, { kind: 'spyAccuse', targetId: suspect }, roster, 'host');
    for (const player of roster) {
      if (player.id === suspect) continue;
      runtime.apply(player.id, { kind: 'spyVote', yes: true }, roster, 'host');
    }
    expect(runtime.play!.phase).toBe('spy-reveal');
    expect(runtime.play!.spy!.outcome).toBe('spy-caught');
    expect(runtime.play!.scoreDeltas![accuser]).toBe(2);
    expect(runtime.play!.scoreDeltas![spyId]).toBe(0);
    expect(runtime.play!.spy!.location).toBe(runtime.secrets.location);
  });

  it('lets only the spy guess, and scores a correct guess', () => {
    const { runtime, roster } = started();
    const spyId = runtime.secrets.spyId!;
    const other = roster.find((player) => player.id !== spyId)!.id;
    expect(runtime.apply(other, { kind: 'spyGuess', location: runtime.secrets.location! }, roster, 'host')).toBe('Only the spy can guess the location');
    expect(runtime.privateView(spyId)?.spy?.location).toBeUndefined();
    expect(runtime.privateView(other)?.spy?.location).toBe(runtime.secrets.location);
    expect(runtime.apply(spyId, { kind: 'spyGuess', location: runtime.secrets.location! }, roster, 'host')).toBeNull();
    expect(runtime.play!.phase).toBe('spy-reveal');
    expect(runtime.play!.scoreDeltas![spyId]).toBe(4);
  });

  it('opens final accusations when time runs out and the spy wins if nobody is convicted', () => {
    const { runtime, roster } = started();
    runtime.play!.timerEndsAt = Date.now() - 1;
    expect(runtime.tick(Date.now(), roster)).toBe(true);
    expect(runtime.play!.phase).toBe('spy-final');
    const spyId = runtime.secrets.spyId!;
    const wrong = runtime.play!.spy!.locations.find((name) => name !== runtime.secrets.location)!;
    expect(runtime.apply(spyId, { kind: 'spyGuess', location: wrong }, roster, 'host')).toBeNull();
    expect(runtime.play!.spy!.outcome).toBe('spy-guess');
  });

  it('lets final nominations convict or leave the spy uncaught', () => {
    const { runtime, roster } = started();
    runtime.play!.timerEndsAt = Date.now() - 1;
    runtime.tick(Date.now(), roster);
    const spyId = runtime.secrets.spyId!;
    runtime.continue(roster);
    expect(runtime.play!.phase).toBe('spy-nominate');
    expect(runtime.play!.spy!.nominatorId).toBe('host');
    for (const nominator of ['host', 'guest', 'bot']) {
      if (runtime.play!.phase === 'spy-reveal') break;
      expect(runtime.play!.spy!.nominatorId).toBe(nominator);
      const target = roster.find((player) => player.id !== nominator)!.id;
      runtime.apply(nominator, { kind: 'spyNominate', targetId: target }, roster, 'host');
      for (const player of roster) {
        if (player.id === target) continue;
        runtime.apply(player.id, { kind: 'spyVote', yes: false }, roster, 'host');
      }
    }
    expect(runtime.play!.phase).toBe('spy-reveal');
    expect(runtime.play!.spy!.outcome).toBe('spy-survived');
    expect(runtime.play!.scoreDeltas![spyId]).toBe(2);
  });
});
