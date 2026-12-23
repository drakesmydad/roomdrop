export type GameId = 'odd' | 'fake' | 'hot';

export type PackTier = 'free' | 'host';

export interface WordPair {
  word: string;
  decoy: string;
  category: string;
}

export interface FakePrompt {
  kind: 'trivia' | 'blank';
  prompt: string;
  answer?: string;
  lies?: string[];
}

export interface Pack {
  id: string;
  name: string;
  blurb: string;
  tier: PackTier;
  adult?: boolean;
  custom?: boolean;
  odd: WordPair[];
  fake: FakePrompt[];
  hot: string[];
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
}

export interface OddTwists {
  decoy: boolean;
  doubleImposter: boolean;
  chaos: boolean;
  textClues: boolean;
}

export interface OddRoleCard {
  playerId: string;
  role: 'crew' | 'imposter';
  display: string;
  category: string;
  decoy: boolean;
  noImposter: boolean;
}

export interface OddAssignment {
  secretWord: string;
  decoyWord: string;
  category: string;
  noImposter: boolean;
  imposterIds: string[];
  cards: Record<string, OddRoleCard>;
}

export interface VoteTally {
  counts: Record<string, number>;
  eliminatedId: string | null;
  tie: boolean;
  tiedIds: string[];
}

export interface OddScoreInput {
  assignment: OddAssignment;
  eliminatedId: string | null;
  lastGuess: string | null;
  playerIds: string[];
}

export interface FakeAnswer {
  id: string;
  authorId: string | null;
  text: string;
  isTruth: boolean;
}

export interface FakeScoreResult {
  deltas: Record<string, number>;
  fools: Array<{ voterId: string; authorId: string }>;
  truthSpotters: string[];
}

export interface HotTally {
  counts: Record<string, number>;
  percentages: Record<string, number>;
  winnerId: string | null;
  tie: boolean;
  tiedIds: string[];
  totalVotes: number;
}

export type Phase =
  | 'lobby'
  | 'odd-reveal'
  | 'odd-clue'
  | 'odd-vote'
  | 'odd-reveal-imposter'
  | 'odd-guess'
  | 'odd-score'
  | 'fake-write'
  | 'fake-vote'
  | 'fake-reveal'
  | 'fake-score'
  | 'hot-vote'
  | 'hot-reveal'
  | 'hot-guess'
  | 'hot-score'
  | 'awards';

export interface RoomSettings {
  game: GameId;
  packIds: string[];
  twists: OddTwists;
  familyFilter: boolean;
}

export interface ChatLine {
  id: string;
  from: string;
  text: string;
}

export interface PublicRoom {
  code: string;
  hostId: string;
  players: Player[];
  settings: RoomSettings;
  phase: Phase;
  round: number;
  scores: Record<string, number>;
  night: NightStats;
  usedPromptKeys: string[];
  odd?: OddPublic;
  fake?: FakePublic;
  hot?: HotPublic;
  awards?: AwardsCard;
  notice?: string;
}

export interface OddPublic {
  category: string;
  clueOrder: string[];
  clueIndex: number;
  clues: Record<string, string>;
  votes: Record<string, string>;
  votedIds: string[];
  tally?: VoteTally;
  revealedImposterIds?: string[];
  noImposter?: boolean;
  secretWord?: string;
  lastGuess?: string | null;
  steal?: boolean;
  scoreDeltas?: Record<string, number>;
}

export interface FakePublic {
  prompt: FakePrompt;
  submittedIds: string[];
  answers?: FakeAnswer[];
  votes: Record<string, string>;
  votedIds: string[];
  scoreDeltas?: Record<string, number>;
  fools?: Array<{ voterId: string; authorId: string }>;
  truthSpotters?: string[];
}

export interface HotPublic {
  prompt: string;
  votes: Record<string, string>;
  votedIds: string[];
  tally?: HotTally;
  winnerId?: string | null;
  guessId?: string | null;
  guessCorrect?: boolean;
  votersRevealed?: boolean;
  scoreDeltas?: Record<string, number>;
}

export interface NightStats {
  fools: Record<string, number>;
  truths: Record<string, number>;
  susVotes: Record<string, number>;
  hotWins: Record<string, number>;
  rounds: number;
}

export interface AwardsCard {
  bestLiar: AwardWinner;
  sharpestDetective: AwardWinner;
  mostSus: AwardWinner;
  comedyMvp: AwardWinner;
  scores: Array<{ id: string; name: string; avatar: string; score: number }>;
}

export interface AwardWinner {
  title: string;
  playerId: string | null;
  name: string;
  avatar: string;
  detail: string;
}

export interface PrivateView {
  playerId: string;
  oddCard?: OddRoleCard;
}

export interface ClientMessage {
  type: 'hello' | 'action' | 'ping';
  player?: { id: string; name: string; avatar: string };
  action?: RoomAction;
}

export type RoomAction =
  | { type: 'join'; name: string; avatar: string }
  | { type: 'kick'; playerId: string }
  | { type: 'addBot' }
  | { type: 'setGame'; game: GameId }
  | { type: 'setPacks'; packIds: string[] }
  | { type: 'setTwists'; twists: Partial<OddTwists> }
  | { type: 'setFilter'; familyFilter: boolean }
  | { type: 'startRound' }
  | { type: 'readyReveal' }
  | { type: 'submitClue'; text: string }
  | { type: 'nextClue' }
  | { type: 'submitVote'; targetId: string }
  | { type: 'submitGuess'; text: string }
  | { type: 'submitFake'; text: string }
  | { type: 'submitFakeVote'; answerId: string }
  | { type: 'submitHotVote'; targetId: string }
  | { type: 'submitHotGuess'; targetId: string }
  | { type: 'continue' }
  | { type: 'endNight' }
  | { type: 'backToLobby' };

export interface HostMessage {
  type: 'welcome' | 'state' | 'error' | 'kicked';
  playerId?: string;
  room?: PublicRoom;
  you?: PrivateView;
  error?: string;
}
