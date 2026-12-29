import type { GameId } from '../types';

export type GameVibe = 'Bluff & Deduce' | 'Wordplay & Wits' | 'Read Your Friends' | 'Draw & Guess' | 'Numbers';

export interface GameInfo {
  id: GameId;
  name: string;
  pitch: string;
  icon: string;
  vibe: GameVibe;
  minPlayers: number;
  maxPlayers: number;
  minutes: string;
  tier: 'free' | 'host';
  theme: string;
}

export const GAME_CATALOG: GameInfo[] = [
  { id: 'odd', name: 'Odd One Out', pitch: 'Answer your secret question. Catch the player whose question was twisted.', icon: '🕵️', vibe: 'Bluff & Deduce', minPlayers: 3, maxPlayers: 12, minutes: '8 min', tier: 'free', theme: 'theme-odd' },
  { id: 'spy', name: 'Spy Hunt', pitch: 'Find the spy who does not know the secret location. Questions are out loud.', icon: '📍', vibe: 'Bluff & Deduce', minPlayers: 3, maxPlayers: 12, minutes: '10 min', tier: 'host', theme: 'theme-odd' },
  { id: 'night', name: 'Night Shift', pitch: 'Werewolves hunt at night. The village votes by day.', icon: '🌙', vibe: 'Bluff & Deduce', minPlayers: 5, maxPlayers: 12, minutes: '12 min', tier: 'host', theme: 'theme-hot' },
  { id: 'truths', name: 'Two Truths & a Lie', pitch: 'Spot the lie in each friend’s story.', icon: '🤥', vibe: 'Bluff & Deduce', minPlayers: 3, maxPlayers: 12, minutes: '10 min', tier: 'host', theme: 'theme-fake' },
  { id: 'fake', name: 'Fake It', pitch: 'Write a lie that sounds true, then catch everyone else’s.', icon: '🎭', vibe: 'Wordplay & Wits', minPlayers: 3, maxPlayers: 12, minutes: '8 min', tier: 'free', theme: 'theme-fake' },
  { id: 'blitz', name: 'Category Blitz', pitch: 'Race a letter and five categories before time runs out.', icon: '⏱️', vibe: 'Wordplay & Wits', minPlayers: 3, maxPlayers: 12, minutes: '6 min', tier: 'host', theme: 'theme-fake' },
  { id: 'emoji', name: 'Emoji Decode', pitch: 'Turn a title into emojis. Everyone else races to guess it.', icon: '😎', vibe: 'Wordplay & Wits', minPlayers: 3, maxPlayers: 12, minutes: '7 min', tier: 'host', theme: 'theme-hot' },
  { id: 'herd', name: 'Herd Mind', pitch: 'Match the most popular answer. Being unique can backfire.', icon: '🐄', vibe: 'Wordplay & Wits', minPlayers: 3, maxPlayers: 12, minutes: '6 min', tier: 'host', theme: 'theme-fake' },
  { id: 'hot', name: 'Hot Seat', pitch: 'Secretly vote for who fits the prompt best.', icon: '🔥', vibe: 'Read Your Friends', minPlayers: 3, maxPlayers: 12, minutes: '5 min', tier: 'free', theme: 'theme-hot' },
  { id: 'rank', name: 'Rank It', pitch: 'Guess the secret ranking your friend just made.', icon: '📊', vibe: 'Read Your Friends', minPlayers: 3, maxPlayers: 12, minutes: '7 min', tier: 'host', theme: 'theme-hot' },
  { id: 'dial', name: 'Dial It', pitch: 'Give a clue for a hidden spot on a spectrum.', icon: '🎛️', vibe: 'Read Your Friends', minPlayers: 3, maxPlayers: 12, minutes: '7 min', tier: 'host', theme: 'theme-odd' },
  { id: 'sketch', name: 'Sketch Chain', pitch: 'Draw a secret prompt, pass it on, and watch the guesses drift.', icon: '✏️', vibe: 'Draw & Guess', minPlayers: 4, maxPlayers: 12, minutes: '10 min', tier: 'host', theme: 'theme-odd' },
  { id: 'guess', name: 'Guesstimate', pitch: 'Estimate a real number, then bet on the closest guess.', icon: '🔢', vibe: 'Numbers', minPlayers: 3, maxPlayers: 12, minutes: '6 min', tier: 'host', theme: 'theme-fake' },
  { id: 'hands', name: 'Hidden Hands', pitch: 'A hidden team strikes at night. The town votes by day.', icon: '🕵️', vibe: 'Bluff & Deduce', minPlayers: 5, maxPlayers: 12, minutes: '12 min', tier: 'host', theme: 'theme-odd' },
  { id: 'cipher', name: 'Team Cipher', pitch: 'Two teams race to find their words from one-word clues.', icon: '🧩', vibe: 'Wordplay & Wits', minPlayers: 4, maxPlayers: 12, minutes: '12 min', tier: 'host', theme: 'theme-fake' },
  { id: 'oneclue', name: 'One Clue', pitch: 'Give one-word clues. Matching clues cancel. Guess the secret word.', icon: '1️⃣', vibe: 'Wordplay & Wits', minPlayers: 3, maxPlayers: 8, minutes: '10 min', tier: 'host', theme: 'theme-hot' },
  { id: 'faceoff', name: 'Funny Face-Off', pitch: 'Answer funny prompts, then vote for the better answer.', icon: '😂', vibe: 'Read Your Friends', minPlayers: 3, maxPlayers: 8, minutes: '12 min', tier: 'host', theme: 'theme-hot' },
  { id: 'forehead', name: 'Forehead Guess', pitch: 'Hold the phone up. Friends shout clues. Tap Got it or Pass.', icon: '🙌', vibe: 'Draw & Guess', minPlayers: 2, maxPlayers: 12, minutes: '8 min', tier: 'host', theme: 'theme-odd' },
];

export const GAME_VIBES: GameVibe[] = ['Bluff & Deduce', 'Wordplay & Wits', 'Read Your Friends', 'Draw & Guess', 'Numbers'];

export function gameInfo(id: GameId): GameInfo {
  return GAME_CATALOG.find((game) => game.id === id) ?? GAME_CATALOG[0]!;
}

export function isPremiumGame(id: GameId): boolean {
  return !['odd', 'fake', 'hot'].includes(id);
}
