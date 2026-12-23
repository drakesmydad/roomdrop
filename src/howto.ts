import type { GameId } from './types';

export const HOW_TO: Record<GameId, { title: string; pitch: string; steps: [string, string, string] }> = {
  odd: {
    title: 'Odd One Out',
    pitch: 'Everyone gets a secret word — except one faker who is trying to blend in.',
    steps: [
      'Hold your card to see the secret word — one player is faking it.',
      'Everyone gives a 1-word clue without making it too obvious.',
      'Vote out the fake! If caught, they get 1 guess to steal the win.',
    ],
  },
  fake: {
    title: 'Fake It',
    pitch: 'Write a lie that sounds true, then try to spot everyone else’s bluff.',
    steps: [
      'Read the weird prompt and type a fake answer that sounds real.',
      'Pick which answer you think is the real one (or funniest).',
      'Earn points every time a friend falls for your lie!',
    ],
  },
  hot: {
    title: 'Hot Seat',
    pitch: 'Secretly vote for the friend who fits the prompt best.',
    steps: [
      'Secretly vote on which friend fits the prompt best.',
      'The winner lands in the Hot Seat.',
      'If they guess who voted for them, they steal bonus points!',
    ],
  },
};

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
