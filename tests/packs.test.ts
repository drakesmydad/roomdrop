import { describe, expect, it } from 'vitest';
import { decodePack, encodePack } from '../src/packs/codec';
import { STARTER_PACKS } from '../src/packs/data';
import { containsProfanity, sanitizeText } from '../src/profanity';
import type { Pack } from '../src/types';

describe('packs and safety', () => {
  it('round-trips a custom pack through the share code', () => {
    const pack: Pack = {
      id: 'custom_test',
      name: 'House Rules',
      blurb: 'Our jokes',
      tier: 'free',
      custom: true,
      odd: [{ question: "What's your favorite food?", imposterQuestion: "What's a food you have not eaten in a year?", category: 'Food' }],
      fake: [{ kind: 'trivia', prompt: 'Mayor was a ____', answer: 'cat' }],
      hot: ['Who brought snacks?'],
    };
    const decoded = decodePack(encodePack(pack));
    expect(decoded.name).toBe(pack.name);
    expect(decoded.odd[0]?.imposterQuestion).toBe("What's a food you have not eaten in a year?");
    expect(decoded.fake[0]?.answer).toBe('cat');
    expect(decoded.hot[0]).toBe('Who brought snacks?');
  });

  it('filters family-unfriendly custom input', () => {
    expect(containsProfanity('what the fuck')).toBe(true);
    expect(sanitizeText('what the fuck', true).toLowerCase()).not.toContain('fuck');
    expect(sanitizeText('what the fuck', false)).toBe('what the fuck');
  });

  it('ships deep starter packs', () => {
    const odd = STARTER_PACKS.flatMap((pack) => pack.odd);
    const fake = STARTER_PACKS.flatMap((pack) => pack.fake);
    const hot = STARTER_PACKS.flatMap((pack) => pack.hot);
    expect(odd.length).toBeGreaterThanOrEqual(25);
    expect(fake.length).toBeGreaterThanOrEqual(20);
    expect(hot.length).toBeGreaterThanOrEqual(20);
    expect(STARTER_PACKS).toHaveLength(6);
  });
});
