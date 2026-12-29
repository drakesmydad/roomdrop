import { describe, expect, it } from 'vitest';
import { isForMe, type WireMessage } from '../src/net/transport';

describe('room relay targeting', () => {
  const hello: WireMessage = { from: 'guest', to: 'host', body: { type: 'hello', player: { id: 'guest', name: 'A', avatar: '🦊' } } };
  const welcome: WireMessage = { from: 'host', to: 'guest', body: { type: 'welcome', playerId: 'guest' } };

  it('delivers host-bound messages only to the host', () => {
    expect(isForMe(hello, 'host', true)).toBe(true);
    expect(isForMe(hello, 'other', false)).toBe(false);
  });

  it('delivers private welcomes only to the addressed guest', () => {
    expect(isForMe(welcome, 'guest', false)).toBe(true);
    expect(isForMe(welcome, 'other', false)).toBe(false);
    expect(isForMe(welcome, 'host', true)).toBe(false);
  });
});
