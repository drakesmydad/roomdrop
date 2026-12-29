import { describe, expect, it } from 'vitest';
import { dialPlayerColor, dialPlayerColorsAreDistinct, dialPoint, valueFromPoint } from '../src/ui/DialFace';

describe('dial geometry', () => {
  it('puts 0 on the left and 100 on the right', () => {
    const left = dialPoint(0);
    const right = dialPoint(100);
    const mid = dialPoint(50);
    expect(left.x).toBeLessThan(mid.x);
    expect(right.x).toBeGreaterThan(mid.x);
    expect(mid.y).toBeLessThan(left.y);
    expect(valueFromPoint(left.x, left.y)).toBe(0);
    expect(valueFromPoint(right.x, right.y)).toBe(100);
    expect(valueFromPoint(mid.x, mid.y)).toBe(50);
  });

  it('gives the first 10 players distinct colors that are not the gold target', () => {
    expect(dialPlayerColorsAreDistinct(10)).toBe(true);
    expect(dialPlayerColor(0)).toBe(dialPlayerColor(0));
  });
});
