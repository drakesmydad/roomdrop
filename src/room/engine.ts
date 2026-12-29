import { buildAwards } from '../awards';
import {
  botClue,
  botFakeAnswer,
  botFakeVote,
  botHotGuess,
  botHotVote,
  botOddVote,
  nextBotIdentity,
} from '../bots';
import { canVoteFake, buildFakeBallot, fakeRoundCount, pickLie, scoreFakeRound } from '../games/fakeIt';
import { canHotVote, scoreHotRound, tallyHotVotes, votersFor } from '../games/hotSeat';
import {
  assignOddRoles,
  scoreOddRound,
  tallyOddVotes,
} from '../games/oddOneOut';
import { gameInfo, isPremiumGame } from '../games/catalog';
import { collectFake, collectHot, collectOdd, packsByIds } from '../packs';
import { PremiumRuntime } from './premium';
import { cleanName, sanitizeText } from '../profanity';
import { loadRecentPrompts, pickFresh, rememberPrompts } from '../promptMemory';
import { randomRng, shuffle, uid, type Rng } from '../rng';
import type {
  FakePrompt,
  GameId,
  NightStats,
  OddAssignment,
  OddTwists,
  Pack,
  Player,
  PrivateView,
  PublicRoom,
  RoomAction,
  RoomSettings,
} from '../types';

const DEFAULT_TWISTS: OddTwists = {
  doubleImposter: false,
  chaos: false,
};

const FAKE_WRITE_MS = 50_000;
const FAKE_VOTE_MS = 35_000;

function emptyNight(): NightStats {
  return { fools: {}, truths: {}, susVotes: {}, hotWins: {}, rounds: 0 };
}

function bump(map: Record<string, number>, id: string, amount = 1): void {
  map[id] = (map[id] ?? 0) + amount;
}

export interface EngineOptions {
  code: string;
  host: Player;
  customPacks?: Pack[];
  rng?: Rng;
}

export class RoomEngine {
  readonly code: string;
  rng: Rng;
  customPacks: Pack[];
  room: PublicRoom;
  private assignment: OddAssignment | null = null;
  private fakePrompt: FakePrompt | null = null;
  private fakeSubs: Record<string, string> = {};
  private fakeRound = 0;
  private fakeMaxRounds = 0;
  private hotSeatOrder: string[] = [];
  private hotSeatIndex = 0;
  private hotQuestion = 1;
  private hotSeatRecap: Array<{ prompt: string; winnerName: string; guessCorrect: boolean }> = [];
  private oddReady = new Set<string>();
  premium: PremiumRuntime;

  constructor(options: EngineOptions) {
    this.code = options.code;
    this.rng = options.rng ?? randomRng();
    this.customPacks = options.customPacks ?? [];
    const settings: RoomSettings = {
      game: 'odd',
      packIds: ['everyday', 'food', 'sports', 'bar'],
      twists: { ...DEFAULT_TWISTS },
      familyFilter: true,
      spyTimerSec: 480,
      sketchDrawSec: 75,
      hotSeatQuestions: 5,
    };
    this.room = {
      code: options.code,
      hostId: options.host.id,
      players: [options.host],
      settings,
      phase: 'lobby',
      round: 0,
      scores: { [options.host.id]: 0 },
      night: emptyNight(),
      usedPromptKeys: [],
    };
    this.premium = new PremiumRuntime(this.rng, () => this.room.settings.familyFilter);
  }

  snapshot(): PublicRoom {
    const snap = structuredClone(this.room);
    if (this.premium.play) snap.play = structuredClone(this.premium.play);
    return snap;
  }

  privateView(playerId: string): PrivateView {
    return {
      playerId,
      oddCard: this.assignment?.cards[playerId],
      play: this.premium.privateView(playerId),
    };
  }

  apply(actorId: string, action: RoomAction): string | null {
    const actor = this.room.players.find((player) => player.id === actorId);
    if (!actor && action.type !== 'join') return 'You are not in this room';

    switch (action.type) {
      case 'join':
        return 'Join must use addPlayer';
      case 'kick':
        if (actorId !== this.room.hostId) return 'Only the host can kick';
        this.kick(action.playerId);
        return null;
      case 'addBot':
        if (actorId !== this.room.hostId) return 'Only the host can add bots';
        this.addBot();
        return null;
      case 'setGame':
        if (actorId !== this.room.hostId) return 'Only the host can switch games';
        this.room.settings.game = action.game;
        return null;
      case 'setPacks':
        if (actorId !== this.room.hostId) return 'Only the host can change packs';
        this.room.settings.packIds = action.packIds;
        return null;
      case 'setTwists':
        if (actorId !== this.room.hostId) return 'Only the host can change twists';
        this.room.settings.twists = { ...this.room.settings.twists, ...action.twists };
        return null;
      case 'setFilter':
        if (actorId !== this.room.hostId) return 'Only the host can change the filter';
        this.room.settings.familyFilter = action.familyFilter;
        return null;
      case 'setSpyTimer':
        if (actorId !== this.room.hostId) return 'Only the host can change the timer';
        if (![20, 300, 360, 480, 600].includes(action.seconds)) return 'Pick a Spy Hunt timer';
        this.room.settings.spyTimerSec = action.seconds;
        return null;
      case 'setSketchTimer':
        if (actorId !== this.room.hostId) return 'Only the host can change the timer';
        if (![15, 60, 75, 90].includes(action.seconds)) return 'Pick a Sketch Chain timer';
        this.room.settings.sketchDrawSec = action.seconds;
        return null;
      case 'setHotSeatQuestions':
        if (actorId !== this.room.hostId) return 'Only the host can change the question count';
        if (![3, 5, 7].includes(action.count)) return 'Pick 3, 5, or 7 Hot Seat questions';
        this.room.settings.hotSeatQuestions = action.count;
        return null;
      case 'startRound':
        if (actorId !== this.room.hostId) return 'Only the host can start';
        return this.startRound();
      case 'readyReveal':
        this.oddReady.add(actorId);
        if (this.room.phase === 'odd-reveal' && this.everyoneReady()) this.beginClues();
        return null;
      case 'submitClue':
        return this.submitClue(actorId, action.text);
      case 'nextClue':
        if (actorId !== this.room.hostId) return 'Only the host can advance clues';
        this.advanceSpokenClue();
        return null;
      case 'submitVote':
        return this.submitOddVote(actorId, action.targetId);
      case 'submitFake':
        return this.submitFake(actorId, action.text);
      case 'submitFakeVote':
        return this.submitFakeVote(actorId, action.answerId);
      case 'submitHotVote':
        return this.submitHotVote(actorId, action.targetId);
      case 'submitHotGuess':
        return this.submitHotGuess(actorId, action.targetId);
      case 'continue':
        if (actorId !== this.room.hostId) return 'Only the host can continue';
        this.continuePhase();
        return null;
      case 'endNight':
        if (actorId !== this.room.hostId) return 'Only the host can end the night';
        this.showAwards();
        return null;
      case 'backToLobby':
        if (actorId !== this.room.hostId) return 'Only the host can return to lobby';
        this.room.phase = 'lobby';
        this.room.odd = undefined;
        this.room.fake = undefined;
        this.room.hot = undefined;
        this.room.play = undefined;
        this.premium.play = null;
        return null;
      case 'play': {
        const error = this.premium.apply(actorId, action.payload, this.room.players, this.room.hostId);
        if (!error) this.room.play = this.premium.play ?? undefined;
        return error;
      }
      default:
        return 'Unknown action';
    }
  }

  addPlayer(player: Player): string | null {
    const existing = this.room.players.find((item) => item.id === player.id);
    if (existing) {
      existing.connected = true;
      existing.name = player.name;
      existing.avatar = player.avatar;
      return null;
    }
    if (this.room.players.length >= 12) return 'Room is full';
    if (this.room.phase !== 'lobby') return 'Round already started';
    const name = cleanName(player.name, this.room.settings.familyFilter);
    this.room.players.push({ ...player, name, connected: true, isHost: false });
    this.room.scores[player.id] = this.room.scores[player.id] ?? 0;
    return null;
  }

  markDisconnected(playerId: string): void {
    const player = this.room.players.find((item) => item.id === playerId);
    if (player && !player.isBot) player.connected = false;
  }

  addBot(): void {
    if (this.room.players.length >= 12) return;
    const ident = nextBotIdentity(this.room.players);
    const bot: Player = {
      id: uid('bot'),
      name: ident.name,
      avatar: ident.avatar,
      isHost: false,
      isBot: true,
      connected: true,
    };
    this.room.players.push(bot);
    this.room.scores[bot.id] = 0;
  }

  kick(playerId: string): void {
    if (playerId === this.room.hostId) return;
    this.room.players = this.room.players.filter((player) => player.id !== playerId);
    delete this.room.scores[playerId];
  }

  tickBots(): boolean {
    let changed = this.tickFake(Date.now());
    changed = this.premium.tick(Date.now(), this.room.players) || changed;
    if (changed && this.premium.play) this.room.play = this.premium.play;
    const bots = this.room.players.filter((player) => player.isBot);
    for (const bot of bots) {
      changed = this.actBot(bot) || changed;
    }
    if (this.premium.play) {
      this.room.play = this.premium.play;
      if (this.premium.play.scoreDeltas && this.room.phase === 'play' && /reveal|score/.test(this.premium.play.phase) && this.premium.play.phase.endsWith('score') === false) {
        /* scores applied when host continues from reveal */
      }
    }
    return changed;
  }

  private actBot(bot: Player): boolean {
    const phase = this.room.phase;
    if (phase === 'odd-reveal' && !this.oddReady.has(bot.id)) {
      this.oddReady.add(bot.id);
      if (this.everyoneReady()) this.beginClues();
      return true;
    }
    if (phase === 'odd-clue' && !this.room.odd?.clues[bot.id]) {
      this.submitClue(bot.id, botClue(this.assignment?.cards[bot.id], this.rng));
      return true;
    }
    if (phase === 'odd-vote' && !this.room.odd?.votes[bot.id]) {
      this.submitOddVote(bot.id, botOddVote(this.room, bot, this.assignment?.cards[bot.id], this.rng));
      return true;
    }
    if (phase === 'fake-write' && !this.fakeSubs[bot.id] && this.fakePrompt) {
      const lie = botFakeAnswer(this.fakePrompt, this.rng, Object.values(this.fakeSubs));
      const error = this.submitFake(bot.id, lie);
      if (error) this.submitFake(bot.id, `${lie} ${bot.name.split(' ')[0]}`);
      return true;
    }
    if (phase === 'fake-vote' && !this.room.fake?.votes[bot.id]) {
      const vote = botFakeVote(this.room, bot.id, this.rng);
      if (vote) this.submitFakeVote(bot.id, vote);
      return true;
    }
    if (phase === 'hot-vote' && !this.room.hot?.votes[bot.id]) {
      this.submitHotVote(bot.id, botHotVote(this.room, bot.id, this.rng));
      return true;
    }
    if (phase === 'hot-guess' && this.room.hot?.winnerId === bot.id && !this.room.hot.guessId) {
      this.submitHotGuess(bot.id, botHotGuess(this.room, bot.id, this.rng));
      return true;
    }
    if (this.room.phase === 'play') {
      const acted = this.premium.botAct(bot, this.room.players);
      if (acted) this.room.play = this.premium.play ?? undefined;
      return acted;
    }
    return false;
  }

  private everyoneReady(): boolean {
    return this.room.players.every((player) => this.oddReady.has(player.id) || player.isBot);
  }

  private startRound(): string | null {
    const min = gameInfo(this.room.settings.game).minPlayers;
    if (this.room.players.length < min) return `Need at least ${min} players — add bots!`;
    const packs = packsByIds(this.room.settings.packIds, this.customPacks);
    this.room.round += 1;
    this.room.night.rounds += 1;
    this.room.notice = undefined;
    this.oddReady = new Set();
    this.assignment = null;
    this.fakePrompt = null;
    this.fakeSubs = {};
    this.room.odd = undefined;
    this.room.fake = undefined;
    this.room.hot = undefined;
    this.room.play = undefined;
    this.premium.play = null;

    const game = this.room.settings.game;
    if (game === 'odd') return this.startOdd(packs);
    if (game === 'fake') {
      this.room.usedPromptKeys = this.room.usedPromptKeys.filter((key) => !key.startsWith('fake:'));
      this.fakeRound = 1;
      this.fakeMaxRounds = fakeRoundCount(this.room.players.length);
      return this.startFake(packs);
    }
    if (game === 'hot') return this.startHot(packs);
    if (isPremiumGame(game)) {
      const error = this.premium.start(game, this.room.players, {
        spyTimerSec: this.room.settings.spyTimerSec ?? 480,
        sketchDrawSec: this.room.settings.sketchDrawSec ?? 75,
        hostId: this.room.hostId,
      });
      this.room.play = this.premium.play ?? undefined;
      this.room.phase = 'play';
      return error;
    }
    return 'Unknown game';
  }

  private startOdd(packs: Pack[]): string | null {
    const pairs = collectOdd(packs);
    if (pairs.length === 0) return 'Pick a pack with Odd One Out questions';
    const pair = pickFresh(pairs, (item) => `odd:${item.question}`, this.room.usedPromptKeys, loadRecentPrompts(), this.rng);
    this.room.usedPromptKeys.push(`odd:${pair.question}`);
    rememberPrompts([`odd:${pair.question}`]);
    this.assignment = assignOddRoles(
      this.room.players.map((player) => player.id),
      pair,
      this.room.settings.twists,
      this.rng,
    );
    this.room.odd = {
      category: pair.category,
      clueOrder: shuffle(
        this.room.players.map((player) => player.id),
        this.rng,
      ),
      clueIndex: 0,
      clues: {},
      votes: {},
      votedIds: [],
    };
    this.room.phase = 'odd-reveal';
    return null;
  }

  private beginClues(): void {
    this.room.phase = 'odd-clue';
  }

  private submitClue(actorId: string, text: string): string | null {
    if (this.room.phase !== 'odd-clue' || !this.room.odd) return 'Not answer time';
    if (this.room.odd.clues[actorId]) return 'Answer already locked';
    const clean = sanitizeText(text.trim(), this.room.settings.familyFilter).slice(0, 40);
    if (!clean) return 'Type a short answer';
    this.room.odd.clues[actorId] = clean;
    if (Object.keys(this.room.odd.clues).length >= this.room.players.length) this.beginOddVote();
    return null;
  }

  private advanceSpokenClue(): void {
    if (this.room.phase !== 'odd-clue' || !this.room.odd) return;
    this.beginOddVote();
  }

  private beginOddVote(): void {
    if (!this.room.odd || !this.assignment) return;
    this.room.odd.realQuestion = this.assignment.realQuestion;
    this.room.phase = 'odd-vote';
  }

  private submitOddVote(actorId: string, targetId: string): string | null {
    if (this.room.phase !== 'odd-vote' || !this.room.odd) return 'Not voting yet';
    if (actorId === targetId) return 'You cannot vote for yourself';
    if (!this.room.players.some((player) => player.id === targetId)) return 'Unknown player';
    this.room.odd.votes[actorId] = targetId;
    this.room.odd.votedIds = Object.keys(this.room.odd.votes);
    bump(this.room.night.susVotes, targetId);
    if (this.room.odd.votedIds.length >= this.room.players.length) this.finishOddVote();
    return null;
  }

  private finishOddVote(): void {
    if (!this.room.odd || !this.assignment) return;
    const tally = tallyOddVotes(
      this.room.odd.votes,
      this.room.players.map((player) => player.id),
    );
    this.room.odd.tally = tally;
    this.room.odd.revealedImposterIds = this.assignment.imposterIds;
    this.room.odd.noImposter = this.assignment.noImposter;
    this.room.odd.realQuestion = this.assignment.realQuestion;
    this.room.odd.imposterQuestion = this.assignment.imposterQuestion;
    this.room.phase = 'odd-reveal-imposter';
  }

  private finishOddScore(): void {
    if (!this.room.odd || !this.assignment) return;
    const deltas = scoreOddRound({
      assignment: this.assignment,
      eliminatedId: this.room.odd.tally?.eliminatedId ?? null,
      playerIds: this.room.players.map((player) => player.id),
    });
    this.room.odd.scoreDeltas = deltas;
    for (const [id, amount] of Object.entries(deltas)) {
      this.room.scores[id] = (this.room.scores[id] ?? 0) + amount;
    }
    this.room.phase = 'odd-score';
  }

  private startFake(packs: Pack[]): string | null {
    const prompts = collectFake(packs);
    if (prompts.length === 0) return 'Pick a pack with Fake It prompts';
    const prompt = pickFresh(prompts, (item) => `fake:${item.prompt}`, this.room.usedPromptKeys, loadRecentPrompts(), this.rng);
    this.room.usedPromptKeys.push(`fake:${prompt.prompt}`);
    rememberPrompts([`fake:${prompt.prompt}`]);
    this.fakePrompt = prompt;
    this.fakeSubs = {};
    const featured = this.room.players[(Math.max(1, this.fakeRound) - 1) % this.room.players.length];
    this.room.fake = {
      prompt,
      submittedIds: [],
      votes: {},
      votedIds: [],
      featuredId: featured?.id,
      round: this.fakeRound,
      maxRounds: this.fakeMaxRounds || fakeRoundCount(this.room.players.length),
      timerEndsAt: Date.now() + FAKE_WRITE_MS,
    };
    this.room.phase = 'fake-write';
    return null;
  }

  private tickFake(now: number): boolean {
    if (!this.room.fake?.timerEndsAt || now < this.room.fake.timerEndsAt) return false;
    if (this.room.phase === 'fake-write' && this.fakePrompt) {
      for (const player of this.room.players) {
        if (this.fakeSubs[player.id]) continue;
        const lie = pickLie(this.fakePrompt, Object.values(this.fakeSubs), this.rng);
        const error = this.submitFake(player.id, lie);
        if (error) this.submitFake(player.id, `${lie} ${player.name.split(' ')[0]}`);
      }
      if (this.room.phase === 'fake-write' && this.room.fake) {
        this.room.fake.answers = buildFakeBallot(this.fakePrompt, this.fakeSubs, this.rng);
        this.room.phase = 'fake-vote';
        this.room.fake.timerEndsAt = Date.now() + FAKE_VOTE_MS;
      }
      return true;
    }
    if (this.room.phase === 'fake-vote') {
      this.finishFake();
      return true;
    }
    return false;
  }

  private submitFake(actorId: string, text: string): string | null {
    if (this.room.phase !== 'fake-write' || !this.room.fake || !this.fakePrompt) return 'Not writing now';
    const clean = sanitizeText(text.trim(), this.room.settings.familyFilter).slice(0, 80);
    if (!clean) return 'Write a lie';
    if (this.fakePrompt.answer && clean.toLowerCase() === this.fakePrompt.answer.toLowerCase()) {
      return 'Too close to the truth — bluff harder';
    }
    const taken = Object.entries(this.fakeSubs).some(
      ([id, value]) => id !== actorId && value.toLowerCase() === clean.toLowerCase(),
    );
    if (taken) return 'Someone already used that lie';
    this.fakeSubs[actorId] = clean;
    this.room.fake.submittedIds = Object.keys(this.fakeSubs);
    if (this.room.fake.submittedIds.length >= this.room.players.length) {
      this.room.fake.answers = buildFakeBallot(this.fakePrompt, this.fakeSubs, this.rng);
      this.room.phase = 'fake-vote';
      this.room.fake.timerEndsAt = Date.now() + FAKE_VOTE_MS;
    }
    return null;
  }

  private submitFakeVote(actorId: string, answerId: string): string | null {
    if (this.room.phase !== 'fake-vote' || !this.room.fake?.answers) return 'Not voting yet';
    const answer = this.room.fake.answers.find((item) => item.id === answerId);
    if (!answer) return 'Unknown answer';
    if (this.room.fake.votes[actorId]) return 'Vote already locked';
    if (!canVoteFake(actorId, answer)) return 'You cannot vote for yourself';
    this.room.fake.votes[actorId] = answerId;
    this.room.fake.votedIds = Object.keys(this.room.fake.votes);
    if (this.room.fake.votedIds.length >= this.room.players.length) this.finishFake();
    return null;
  }

  private finishFake(): void {
    if (!this.room.fake?.answers || !this.fakePrompt) return;
    const result = scoreFakeRound(
      this.room.fake.answers,
      this.room.fake.votes,
      this.room.players.map((player) => player.id),
      this.fakePrompt.kind,
    );
    this.room.fake.scoreDeltas = result.deltas;
    this.room.fake.fools = result.fools;
    this.room.fake.truthSpotters = result.truthSpotters;
    for (const fool of result.fools) bump(this.room.night.fools, fool.authorId);
    for (const id of result.truthSpotters) bump(this.room.night.truths, id);
    for (const [id, amount] of Object.entries(result.deltas)) {
      this.room.scores[id] = (this.room.scores[id] ?? 0) + amount;
    }
    this.room.fake.timerEndsAt = undefined;
    this.room.phase = 'fake-reveal';
  }

  private startHot(packs: Pack[]): string | null {
    const prompts = collectHot(packs);
    if (prompts.length === 0) return 'Pick a pack with Hot Seat prompts';
    this.hotSeatOrder = this.room.players.map((player) => player.id);
    this.hotSeatIndex = 0;
    this.hotQuestion = 1;
    this.hotSeatRecap = [];
    this.room.usedPromptKeys = this.room.usedPromptKeys.filter((key) => !key.startsWith('hot:'));
    return this.beginHotQuestion(packs);
  }

  private beginHotQuestion(packs: Pack[]): string | null {
    const prompts = collectHot(packs);
    if (prompts.length === 0) return 'Pick a pack with Hot Seat prompts';
    const prompt = pickFresh(prompts, (item) => `hot:${item}`, this.room.usedPromptKeys, loadRecentPrompts(), this.rng);
    this.room.usedPromptKeys.push(`hot:${prompt}`);
    rememberPrompts([`hot:${prompt}`]);
    const seatId = this.hotSeatOrder[this.hotSeatIndex] ?? this.room.players[0]!.id;
    this.room.hot = {
      prompt,
      votes: {},
      votedIds: [],
      seatId,
      question: this.hotQuestion,
      questionsPerSeat: this.room.settings.hotSeatQuestions ?? 5,
    };
    this.room.phase = 'hot-vote';
    return null;
  }

  private submitHotVote(actorId: string, targetId: string): string | null {
    if (this.room.phase !== 'hot-vote' || !this.room.hot) return 'Not voting yet';
    const ids = this.room.players.map((player) => player.id);
    if (this.room.hot.votes[actorId]) return 'Vote already locked';
    if (actorId === targetId) return 'You cannot vote for yourself';
    if (!canHotVote(actorId, targetId, ids)) return 'Pick someone else in the room';
    this.room.hot.votes[actorId] = targetId;
    this.room.hot.votedIds = Object.keys(this.room.hot.votes);
    if (this.room.hot.votedIds.length >= this.room.players.length) {
      const tally = tallyHotVotes(this.room.hot.votes, ids);
      this.room.hot.tally = tally;
      this.room.hot.winnerId = tally.winnerId;
      if (tally.winnerId) bump(this.room.night.hotWins, tally.winnerId);
      this.room.phase = 'hot-reveal';
    }
    return null;
  }

  private submitHotGuess(actorId: string, targetId: string): string | null {
    if (this.room.phase !== 'hot-guess' || !this.room.hot) return 'No guess right now';
    if (actorId !== this.room.hot.winnerId) return 'Only the Hot Seat winner guesses';
    if (targetId === actorId) return 'Pick someone else';
    if (!this.room.players.some((player) => player.id === targetId)) return 'Unknown player';
    this.room.hot.guessId = targetId;
    this.finishHot();
    return null;
  }

  private finishHot(): void {
    if (!this.room.hot) return;
    const result = scoreHotRound(
      this.room.players.map((player) => player.id),
      this.room.hot.winnerId ?? null,
      this.room.hot.guessId ?? null,
      this.room.hot.votes,
    );
    this.room.hot.guessCorrect = result.guessCorrect;
    this.room.hot.votersRevealed = true;
    this.room.hot.scoreDeltas = result.deltas;
    for (const [id, amount] of Object.entries(result.deltas)) {
      this.room.scores[id] = (this.room.scores[id] ?? 0) + amount;
    }
    const winnerName = this.room.players.find((player) => player.id === this.room.hot?.winnerId)?.name ?? 'Nobody';
    this.hotSeatRecap.push({ prompt: this.room.hot.prompt, winnerName, guessCorrect: Boolean(result.guessCorrect) });
    this.room.hot.recap = [...this.hotSeatRecap];
    this.room.phase = 'hot-score';
  }

  private continuePhase(): void {
    const phase = this.room.phase;
    if (phase === 'odd-reveal-imposter') {
      this.finishOddScore();
      return;
    }
    if (phase === 'fake-reveal') {
      this.room.phase = 'fake-score';
      return;
    }
    if (phase === 'hot-reveal') {
      this.room.phase = 'hot-guess';
      return;
    }
    if (phase === 'play') {
      const play = this.premium.play;
      if (!play) return;
      if (play.phase === 'truths-reveal' || play.phase === 'blitz-review' || play.phase === 'night-day' || play.phase === 'spy-final' || play.phase === 'faceoff-reveal' || play.phase === 'faceoff-round' || play.phase === 'hands-day' || play.phase === 'oneclue-review' || play.phase === 'oneclue-reveal') {
        this.premium.continue(this.room.players);
        this.room.play = this.premium.play ?? undefined;
        return;
      }
      if (play.scoreDeltas) {
        for (const [id, amount] of Object.entries(play.scoreDeltas)) {
          this.room.scores[id] = (this.room.scores[id] ?? 0) + amount;
        }
        play.scoreDeltas = undefined;
      }
      this.room.phase = 'score';
      this.room.play = play;
      return;
    }
    if (phase === 'fake-score' && this.fakeRound < this.fakeMaxRounds) {
      this.fakeRound += 1;
      this.room.round += 1;
      this.room.night.rounds += 1;
      this.fakePrompt = null;
      this.fakeSubs = {};
      this.room.fake = undefined;
      const packs = packsByIds(this.room.settings.packIds, this.customPacks);
      this.startFake(packs);
      return;
    }
    if (phase === 'hot-score') {
      const perSeat = this.room.settings.hotSeatQuestions ?? 5;
      const packs = packsByIds(this.room.settings.packIds, this.customPacks);
      if (this.hotQuestion < perSeat) {
        this.hotQuestion += 1;
        this.room.hot = undefined;
        this.beginHotQuestion(packs);
        return;
      }
      if (this.hotSeatIndex < this.hotSeatOrder.length - 1) {
        this.hotSeatIndex += 1;
        this.hotQuestion = 1;
        this.hotSeatRecap = [];
        this.room.hot = undefined;
        this.beginHotQuestion(packs);
        return;
      }
    }
    if (phase === 'odd-score' || phase === 'fake-score' || phase === 'hot-score' || phase === 'score' || phase === 'awards') {
      this.room.phase = 'lobby';
      this.room.play = undefined;
      this.premium.play = null;
    }
  }

  showAwards(): void {
    this.room.awards = buildAwards(this.room.players, this.room.scores, this.room.night);
    this.room.phase = 'awards';
  }

  setCustomPacks(packs: Pack[]): void {
    this.customPacks = packs;
  }
}

export function minPlayersFor(game: GameId): number {
  return gameInfo(game).minPlayers;
}

export function votersHiddenList(room: PublicRoom): string[] {
  if (!room.hot?.winnerId) return [];
  return votersFor(room.hot.winnerId, room.hot.votes);
}
