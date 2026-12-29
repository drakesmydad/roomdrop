import { describe, expect, it } from 'vitest';
import { EMOJI_CATEGORIES, EMOJI_COUNT, searchEmojis } from '../src/games/emojiCatalog';

describe('emoji catalog', () => {
  it('ships several hundred categorized emojis', () => {
    expect(EMOJI_CATEGORIES.map((category) => category.id)).toEqual([
      'smileys',
      'people',
      'animals',
      'food',
      'activities',
      'travel',
      'objects',
      'symbols',
      'flags',
    ]);
    expect(EMOJI_COUNT).toBeGreaterThanOrEqual(300);
  });

  it('finds emojis by name', () => {
    expect(searchEmojis('pizza').some((item) => item.emoji === '🍕')).toBe(true);
    expect(searchEmojis('cat').some((item) => item.emoji === '🐱')).toBe(true);
  });
});
