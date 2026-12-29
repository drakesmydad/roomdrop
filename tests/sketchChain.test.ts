import { describe, expect, it } from 'vitest';
import { simplifyStrokes, sketchActorId, sketchStepCount, sketchStepKind } from '../src/games/premiumLogic';
import { PremiumRuntime } from '../src/room/premium';
import { mulberry32 } from '../src/rng';
import type { Player, Stroke } from '../src/types';

function roster(count: number): Player[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index}`,
    name: `P${index}`,
    avatar: '🦊',
    isHost: index === 0,
    isBot: false,
    connected: true,
  }));
}

function doodle(): Stroke[] {
  return [{ color: '#ff5a6a', points: [[10, 10], [40, 40], [80, 20]] }];
}

describe('sketch chain', () => {
  it('assigns each player once per chain on an even table and ends on a guess', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(sketchStepCount(4)).toBe(4);
    for (let chain = 0; chain < ids.length; chain += 1) {
      const actors = Array.from({ length: sketchStepCount(4) }, (_, step) => sketchActorId(ids, chain, step));
      expect(new Set(actors).size).toBe(4);
      expect(actors[0]).toBe(ids[chain]);
      expect(sketchStepKind(sketchStepCount(4) - 1)).toBe('guess');
    }
  });

  it('adds a final guess on an odd table so the chain still ends on a guess', () => {
    expect(sketchStepCount(5)).toBe(6);
    expect(sketchStepKind(5)).toBe('guess');
    expect(sketchActorId(['a', 'b', 'c', 'd', 'e'], 0, 5)).toBe('a');
  });

  it('keeps a simplified drawing under the relay-safe payload size', () => {
    const dense: Stroke[] = Array.from({ length: 30 }, (_, stroke) => ({
      color: '#ffc857',
      points: Array.from({ length: 400 }, (_, index) => [index * 0.4, stroke * 3 + (index % 7)] as [number, number]),
    }));
    const simplified = simplifyStrokes(dense);
    expect(JSON.stringify(simplified).length).toBeLessThan(18000);
    expect(simplified[0]!.points.length).toBeGreaterThan(2);
  });

  it('reveals each chain in order, prompt first and drawings included', () => {
    const players = roster(4);
    const runtime = new PremiumRuntime(mulberry32(2), () => false);
    runtime.start('sketch', players, { sketchDrawSec: 75 });
    const ids = players.map((player) => player.id);
    for (let step = 0; step < 4; step += 1) {
      for (const id of ids) {
        if (runtime.play!.phase === 'sketch-draw') runtime.apply(id, { kind: 'draw', strokes: doodle() }, players, 'p0');
        else runtime.apply(id, { kind: 'text', text: `guess-${id}-${step}` }, players, 'p0');
      }
    }
    expect(runtime.play!.phase).toBe('sketch-reveal');
    expect(runtime.play!.sketch!.chains).toHaveLength(4);
    expect(runtime.play!.sketch!.chains![0]![1]!.strokes?.length).toBeGreaterThan(0);
    expect(runtime.privateView('p1')?.sketch?.strokes).toBeUndefined();

    const seen: string[] = [];
    for (let i = 0; i < 40; i += 1) {
      if (runtime.play!.phase !== 'sketch-reveal') break;
      const chain = runtime.play!.sketch!.chains![runtime.play!.sketch!.revealChain ?? 0]!;
      const step = chain[runtime.play!.sketch!.revealStep ?? 0]!;
      seen.push(`${runtime.play!.sketch!.revealChain}:${step.kind}`);
      runtime.apply('p0', { kind: 'sketchNext' }, players, 'p0');
    }
    expect(seen[0]).toBe('0:prompt');
    expect(seen[1]).toBe('0:draw');
    expect(seen.filter((item) => item.startsWith('0:')).at(-1)).toBe('0:guess');
    expect(seen.some((item) => item.startsWith('1:prompt'))).toBe(true);
    expect(runtime.play!.phase).toBe('sketch-vote');
    expect(runtime.apply('p1', { kind: 'sketchNext' }, players, 'p0')).toBe('That move is not available now');
  });

  it('passes a drawing to the next player privately', () => {
    const players = roster(4);
    const runtime = new PremiumRuntime(mulberry32(5), () => false);
    runtime.start('sketch', players, { sketchDrawSec: 75 });
    for (const player of players) runtime.apply(player.id, { kind: 'draw', strokes: doodle() }, players, 'p0');
    expect(runtime.play!.phase).toBe('sketch-guess');
    const guesser = runtime.privateView('p1');
    expect(guesser?.sketch?.strokes?.length).toBeGreaterThan(0);
    expect(runtime.privateView('p0')?.sketch?.prompt).toBeUndefined();
  });
});
