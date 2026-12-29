import { EXTRA_HOT_PROMPTS } from '../games/content';
import { STARTER_PACKS } from './data';
import type { FakePrompt, GameId, Pack, QuestionPair } from '../types';

export { STARTER_PACKS, AVATARS, BOT_ROSTER } from './data';
export { encodePack, decodePack, sharePackUrl } from './codec';

export function allPacks(custom: Pack[]): Pack[] {
  return [...STARTER_PACKS, ...custom];
}

export function packsByIds(ids: string[], custom: Pack[]): Pack[] {
  const catalog = allPacks(custom);
  const selected = catalog.filter((pack) => ids.includes(pack.id));
  return selected.length > 0 ? selected : [STARTER_PACKS[0]!];
}

export function collectOdd(packs: Pack[]): QuestionPair[] {
  return packs.flatMap((pack) => pack.odd);
}

export function collectFake(packs: Pack[]): FakePrompt[] {
  return packs.flatMap((pack) => pack.fake);
}

export function collectHot(packs: Pack[]): string[] {
  return [...new Set([...packs.flatMap((pack) => pack.hot), ...EXTRA_HOT_PROMPTS])];
}

export function packHasGame(pack: Pack, game: GameId): boolean {
  if (game === 'odd') return pack.odd.length > 0;
  if (game === 'fake') return pack.fake.length > 0;
  return pack.hot.length > 0;
}

export function emptyCustomPack(): Pack {
  return {
    id: `custom_${Date.now().toString(36)}`,
    name: 'My Pack',
    blurb: 'Homemade chaos',
    tier: 'free',
    custom: true,
    odd: [{ question: "What's your favorite snack?", imposterQuestion: "What's a snack you secretly dislike?", category: 'Custom' }],
    fake: [{ kind: 'blank', prompt: 'The group chat exploded because ____.', lies: ['someone sent a voice note'] }],
    hot: ['Who is most likely to start this pack?'],
  };
}
