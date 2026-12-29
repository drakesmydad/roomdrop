export type GameId =
  | 'odd'
  | 'fake'
  | 'hot'
  | 'spy'
  | 'sketch'
  | 'dial'
  | 'herd'
  | 'guess'
  | 'truths'
  | 'blitz'
  | 'emoji'
  | 'rank'
  | 'night'
  | 'forehead'
  | 'faceoff'
  | 'hands'
  | 'cipher'
  | 'oneclue';

export type PackTier = 'free' | 'host';

export interface QuestionPair {
  question: string;
  imposterQuestion: string;
  category: string;
}

/** @deprecated Use QuestionPair. Kept so older imports still type-check during the question rewrite. */
export type WordPair = QuestionPair;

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
  odd: QuestionPair[];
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
  doubleImposter: boolean;
  chaos: boolean;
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
  realQuestion: string;
  imposterQuestion: string;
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
  | 'odd-score'
  | 'fake-write'
  | 'fake-vote'
  | 'fake-reveal'
  | 'fake-score'
  | 'hot-vote'
  | 'hot-reveal'
  | 'hot-guess'
  | 'hot-score'
  | 'play'
  | 'score'
  | 'awards';

export interface RoomSettings {
  game: GameId;
  packIds: string[];
  twists: OddTwists;
  familyFilter: boolean;
  spyTimerSec: number;
  sketchDrawSec: number;
  hotSeatQuestions: number;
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
  play?: PlayPublic;
  awards?: AwardsCard;
  notice?: string;
}

export interface Stroke {
  color: string;
  width?: number;
  points: Array<[number, number]>;
}

export interface PlayPublic {
  game: GameId;
  phase: string;
  step: string;
  instruction: string;
  timerEndsAt?: number;
  submittedIds: string[];
  scoreDeltas?: Record<string, number>;
  spy?: {
    locations: string[];
    askerId?: string;
    answeringId?: string;
    blockedAskId?: string;
    accusedIds: string[];
    accusation?: {
      accuserId: string;
      suspectId: string;
      votes: Record<string, boolean>;
      final: boolean;
    };
    nominatorId?: string;
    nominatedIds: string[];
    nominatorOrder: string[];
    remainingMs?: number;
    paused?: boolean;
    askCount: number;
    spyId?: string;
    location?: string;
    roles?: Record<string, string>;
    spyGuess?: string;
    outcome?: string;
  };
  sketch?: {
    turn: number;
    maxTurns: number;
    mode: 'draw' | 'guess';
    chains?: Array<Array<{ playerId: string; kind: 'prompt' | 'draw' | 'guess'; text?: string; strokes?: Stroke[] }>>;
    votes: Record<string, string>;
    revealChain?: number;
    revealStep?: number;
    graceUntil?: number;
  };
  dial?: {
    left: string;
    right: string;
    clueGiverId: string;
    clue?: string;
    guesses: Record<string, number>;
    target?: number;
  };
  herd?: {
    prompt: string;
    answers: Record<string, string>;
    groups?: Record<string, string[]>;
    pinkCow: boolean;
  };
  guess?: {
    question: string;
    note?: string;
    answer?: number;
    guesses: Record<string, number>;
    bets: Record<string, string>;
    rule: string;
  };
  truths?: {
    order: string[];
    index: number;
    ownerId?: string;
    cards?: string[];
    votes: Record<string, number>;
    lieIndex?: number;
  };
  blitz?: {
    letter: string;
    categories: string[];
    answers: Record<string, Record<string, string>>;
    vetoes: Record<string, string[]>;
  };
  emoji?: {
    category: string;
    clueGiverId: string;
    emojis: string[];
    title?: string;
    guesses: Record<string, string>;
    solvedIds: string[];
  };
  rank?: {
    criterion: string;
    items: string[];
    rankerId: string;
    secret?: string[];
    guesses: Record<string, string[]>;
  };
  forehead?: {
    guesserId: string;
    deck: string;
    word?: string;
    got: number;
    passed: number;
    turn: number;
    turns: number;
  };
  faceoff?: {
    round: number;
    prompt?: string;
    promptIndex: number;
    promptCount: number;
    answers?: Array<{ id: string; text: string; authorId?: string; votes?: number }>;
    votes: Record<string, string>;
  };
  hands?: {
    day: number;
    alive: string[];
    out: string[];
    announcement?: string;
    votes: Record<string, string>;
    actedIds: string[];
    winner?: 'mafia' | 'town';
  };
  cipher?: {
    words: string[];
    revealed: Record<string, string>;
    turn: 'red' | 'blue';
    clue?: string;
    clueCount?: number;
    guessesLeft: number;
    captainIds: { red: string; blue: string };
    teams: Record<string, 'red' | 'blue'>;
    winner?: 'red' | 'blue';
    log: string[];
  };
  oneclue?: {
    round: number;
    maxRounds: number;
    guesserId: string;
    word?: string;
    clues: Record<string, string>;
    cancelled: string[];
    guess?: string;
    correct?: boolean;
    teamScore: number;
  };
  night?: {
    day: number;
    alive: string[];
    dead: string[];
    votes: Record<string, string>;
    announcement?: string;
    winner?: 'wolves' | 'village';
    actedIds: string[];
  };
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
  realQuestion?: string;
  imposterQuestion?: string;
  scoreDeltas?: Record<string, number>;
}

export interface FakePublic {
  prompt: FakePrompt;
  submittedIds: string[];
  answers?: FakeAnswer[];
  votes: Record<string, string>;
  votedIds: string[];
  featuredId?: string;
  round?: number;
  maxRounds?: number;
  timerEndsAt?: number;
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
  seatId?: string;
  question?: number;
  questionsPerSeat?: number;
  recap?: Array<{ prompt: string; winnerName: string; guessCorrect: boolean }>;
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
  play?: {
    spy?: { isSpy: boolean; location?: string; role: string };
    sketch?: { prompt?: string; strokes?: Stroke[]; guess?: string };
    dial?: { target?: number };
    truths?: { cards: string[]; lieIndex: number };
    emoji?: { title?: string };
    rank?: { items: string[] };
    night?: { role: string; teammates: string[]; seerResult?: string };
    forehead?: { word?: string; guesser: boolean };
    faceoff?: { prompts: string[] };
    hands?: { role: string; teammates: string[]; check?: string };
    cipher?: { key?: Record<string, string>; captain: boolean; team: 'red' | 'blue' };
    oneclue?: { word?: string; guesser: boolean };
    blitz?: { answers: Record<string, string> };
    spectator?: boolean;
  };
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
  | { type: 'setSpyTimer'; seconds: number }
  | { type: 'setSketchTimer'; seconds: number }
  | { type: 'setHotSeatQuestions'; count: number }
  | { type: 'startRound' }
  | { type: 'readyReveal' }
  | { type: 'submitClue'; text: string }
  | { type: 'nextClue' }
  | { type: 'submitVote'; targetId: string }
  | { type: 'submitFake'; text: string }
  | { type: 'submitFakeVote'; answerId: string }
  | { type: 'submitHotVote'; targetId: string }
  | { type: 'submitHotGuess'; targetId: string }
  | { type: 'continue' }
  | { type: 'endNight' }
  | { type: 'backToLobby' }
  | { type: 'play'; payload: PlayPayload };

export type PlayPayload =
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number }
  | { kind: 'dial'; value: number }
  | { kind: 'rank'; order: string[] }
  | { kind: 'draw'; strokes: Stroke[] }
  | { kind: 'sketchNext' }
  | { kind: 'emoji'; emojis: string[] }
  | { kind: 'vote'; targetId: string }
  | { kind: 'choice'; value: string }
  | { kind: 'truths'; truths: [string, string]; lie: string }
  | { kind: 'answers'; answers: Record<string, string>; done?: boolean }
  | { kind: 'spyAsk'; to: string }
  | { kind: 'spyAnswered' }
  | { kind: 'spyAccuse'; targetId: string }
  | { kind: 'spyVote'; yes: boolean }
  | { kind: 'spyGuess'; location: string }
  | { kind: 'spyNominate'; targetId: string }
  | { kind: 'spyStartFinal' }
  | { kind: 'night'; targetId: string }
  | { kind: 'dummy' }
  | { kind: 'veto'; playerId: string; category: string }
  | { kind: 'skipTimer' }
  | { kind: 'truthVote'; index: number }
  | { kind: 'forehead'; action: 'got' | 'pass' }
  | { kind: 'faceoff'; answers: Record<string, string> }
  | { kind: 'hands'; targetId: string }
  | { kind: 'cipherClue'; word: string; count: number }
  | { kind: 'cipherGuess'; word: string }
  | { kind: 'cipherPass' }
  | { kind: 'clueCancel'; playerId: string };

export interface HostMessage {
  type: 'welcome' | 'state' | 'error' | 'kicked';
  playerId?: string;
  room?: PublicRoom;
  you?: PrivateView;
  error?: string;
}
