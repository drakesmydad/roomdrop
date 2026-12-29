import { AVATARS, BOT_ROSTER } from './packs/data';
import { pickLie } from './games/fakeIt';
import { pickOne, type Rng } from './rng';
import type { FakePrompt, OddRoleCard, Player, PublicRoom } from './types';

const ODD_CLUES_CREW = ['classic', 'weekend', 'iconic', 'loud', 'snack', 'radio', 'groupchat', 'tailgate', 'neon', 'pocket'];
const ODD_CLUES_IMP = ['maybe', 'popular', 'nearby', 'similar', 'vibes', 'kinda', 'famous', 'usual', 'close', 'round'];

const FAKE_LINES = [
  'a haunted Roomba with tenure',
  'three raccoons in a trench coat',
  'the mayor of Snack Town',
  'an unpaid internship at destiny',
  'a strongly worded casserole',
  'my last remaining brain cell',
  'a group chat named "consequences"',
  'the concept of a Tuesday',
];

export function nextBotIdentity(existing: Player[]): { name: string; avatar: string } {
  const usedNames = new Set(existing.map((player) => player.name));
  const usedAvatars = new Set(existing.map((player) => player.avatar));
  const free = BOT_ROSTER.find((bot) => !usedNames.has(bot.name) && !usedAvatars.has(bot.avatar));
  if (free) return free;
  const n = existing.filter((player) => player.isBot).length + 1;
  const avatar = AVATARS.find((item) => !usedAvatars.has(item)) ?? '🎲';
  const named = BOT_ROSTER.find((bot) => !usedNames.has(bot.name));
  return { name: named?.name ?? `Bot ${n}`, avatar };
}

export function botClue(card: OddRoleCard | undefined, rng: Rng): string {
  const pool = card?.role === 'imposter' && !card.decoy ? ODD_CLUES_IMP : ODD_CLUES_CREW;
  const hint = card?.display && card.display !== "YOU'RE THE ODD ONE OUT" ? card.display.split(' ')[0] : '';
  if (hint && rng() > 0.45) return hint.slice(0, 12).toLowerCase();
  return pickOne(pool, rng);
}

export function botFakeAnswer(prompt: FakePrompt, rng: Rng, used: string[] = []): string {
  const blocked = [...used, prompt.answer ?? ''].filter(Boolean);
  if (prompt.lies && prompt.lies.length > 0 && rng() > 0.25) {
    const lie = pickLie(prompt, blocked, rng);
    if (!blocked.some((item) => item.toLowerCase() === lie.toLowerCase())) return lie;
  }
  const fallback = FAKE_LINES.find((line) => !blocked.some((item) => item.toLowerCase() === line.toLowerCase()));
  return fallback ?? `${pickOne(FAKE_LINES, rng)} ${Math.floor(rng() * 90) + 10}`;
}

export function botOddVote(room: PublicRoom, bot: Player, card: OddRoleCard | undefined, rng: Rng): string {
  const others = room.players.filter((player) => player.id !== bot.id);
  if (card?.role === 'imposter' && !card.noImposter) {
    const crew = others.filter((player) => player.id !== bot.id);
    return pickOne(crew.length ? crew : others, rng).id;
  }
  const humans = others.filter((player) => !player.isBot);
  if (humans.length && rng() > 0.55) return pickOne(humans, rng).id;
  return pickOne(others, rng).id;
}

export function botFakeVote(room: PublicRoom, botId: string, rng: Rng): string | null {
  const answers = room.fake?.answers ?? [];
  const legal = answers.filter((answer) => answer.authorId !== botId);
  if (legal.length === 0) return null;
  const truth = legal.find((answer) => answer.isTruth);
  if (truth && rng() > 0.62) return truth.id;
  return pickOne(legal, rng).id;
}

export function botHotVote(room: PublicRoom, botId: string, rng: Rng): string {
  const others = room.players.filter((player) => player.id !== botId);
  const humans = others.filter((player) => !player.isBot);
  if (humans.length && rng() > 0.4) return pickOne(humans, rng).id;
  return pickOne(others, rng).id;
}

export function botHotGuess(room: PublicRoom, winnerId: string, rng: Rng): string {
  const votes = room.hot?.votes ?? {};
  const voters = Object.entries(votes)
    .filter(([, target]) => target === winnerId)
    .map(([id]) => id);
  if (voters.length && rng() > 0.35) return pickOne(voters, rng);
  const others = room.players.filter((player) => player.id !== winnerId);
  return pickOne(others, rng).id;
}

export function botOddGuess(secret: string, decoy: string, rng: Rng): string {
  if (rng() > 0.55) return secret;
  if (rng() > 0.5) return decoy;
  return pickOne(['pizza', 'the vibes', 'my cousin', 'touchdown'], rng);
}
