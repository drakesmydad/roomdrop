import type { GameId } from './types';
import { gameInfo } from './games/catalog';

const STEPS: Record<GameId, [string, string, string]> = {
  odd: [
    'Hold to see YOUR question. Most people share one question. The faker gets a twisted one.',
    'Type a short answer. Hold again anytime if you forget your question.',
    'The real question appears. Read every answer, then vote out the faker.',
  ],
  fake: [
    'Read the question on your screen and type a fake answer that sounds real.',
    'Tap the answer you think is real, then submit. You cannot pick your own lie. Everyone votes every round.',
    'There is one round per player, each with a new question. Lies earn points when friends fall for them.',
  ],
  hot: [
    'One player is in the hot seat for several questions. Everyone votes, and you cannot vote for yourself.',
    'The vote winner answers who voted for them. Then the next question starts.',
    'After that player’s questions, the seat rotates. A correct voter guess still steals bonus points.',
  ],
  spy: [
    'Hold to see your card. Most players share a secret location and each gets a role. One player is the spy and does not see the location.',
    'Ask questions out loud. The asker taps who they ask. After the answer, that person asks next, but cannot ask back the person who just asked them.',
    'An accusation needs a unanimous yes from everyone except the accused. The spy can stop and guess the location. If time runs out and nobody is convicted, the spy wins.',
  ],
  sketch: [
    'You get a secret prompt. Draw it. No letters.',
    'The next player sees only your drawing and guesses. The next player draws that guess. Keep passing until the chain ends on a guess.',
    'The host reveals each chain one step at a time. Then vote for the funniest chain.',
  ],
  dial: [
    'The clue-giver sees a needle on a half-circle dial.',
    'They type a clue. Everyone else drags the needle to guess.',
    'Closer guesses score more. A bullseye is within 5.',
  ],
  herd: [
    'Everyone answers the same prompt.',
    'Matching the most popular answer scores points.',
    'If you are the only unique answer, you lose a few points.',
  ],
  guess: [
    'Read the question and type your best number guess.',
    'Then bet on whose guess you think is closest.',
    'Closest guess scores 100. A correct bet scores 50.',
  ],
  truths: [
    'Write two truths and one lie about yourself.',
    'Each player’s three statements are shown in turn.',
    'Spotting a lie scores 100. Fooling someone scores 50.',
  ],
  blitz: [
    'A letter and five categories appear. You have 60 seconds. Answers save as you type.',
    'Only answers that start with the letter count. Every word starting with it scores double.',
    'The host can throw out answers. Unique answers score. Matching someone else scores zero.',
  ],
  emoji: [
    'One player turns a title into a short emoji clue.',
    'Everyone else races to type the title.',
    'Faster correct guesses score more.',
  ],
  rank: [
    'The ranker secretly orders five items.',
    'Everyone else drags the items to guess that order.',
    'Each exact position scores 20 points.',
  ],
  night: [
    'Hold to see your secret role: werewolf, seer, medic, or villager.',
    'At night, wolves hunt, the seer checks, and the medic saves.',
    'By day the village votes. Last side standing wins.',
  ],
};

export const HOW_TO: Record<GameId, { title: string; pitch: string; steps: [string, string, string] }> = Object.fromEntries(
  (Object.keys(STEPS) as GameId[]).map((id) => [id, { title: gameInfo(id).name, pitch: gameInfo(id).pitch, steps: STEPS[id] }]),
) as Record<GameId, { title: string; pitch: string; steps: [string, string, string] }>;

const KEY = 'roomdrop.howto';

export function loadSeenHowTo(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function markHowToSeen(game: GameId): void {
  const next = { ...loadSeenHowTo(), [game]: true };
  localStorage.setItem(KEY, JSON.stringify(next));
}
