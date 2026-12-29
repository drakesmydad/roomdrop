import {
  BLITZ_CATEGORIES,
  BLITZ_LETTERS,
  BOT_TRUTHS,
  DIAL_CARDS,
  EMOJI_TITLES,
  GUESS_QUESTIONS,
  HERD_PROMPTS,
  RANK_LISTS,
  SKETCH_PROMPTS,
  SPY_LOCATIONS,
} from '../games/content';
import {
  assignNightRoles,
  assignSpy,
  majorityVote,
  nightWinner,
  scoreBlitz,
  scoreDial,
  scoreEmoji,
  scoreGuesstimate,
  scoreHerd,
  scoreNight,
  scoreRankRound,
  scoreSpyRound,
  scoreTruths,
  spyAskTargets,
  simplifyStrokes,
  strokeWeight,
  sketchActorId,
  sketchStepCount,
  sketchStepKind,
  type NightRole,
  type SpyOutcome,
} from '../games/premiumLogic';
import { fuzzyMatch } from '../games/normalize';
import { TurnRotation } from '../games/rotation';
import { loadRecentPrompts, pickFresh, rememberPrompts, takeUnique } from '../promptMemory';
import { pickOne, shuffle, type Rng } from '../rng';
import { sanitizeText } from '../profanity';
import type { GameId, PlayPayload, PlayPublic, Player, PrivateView, Stroke } from '../types';
import { applyParty, botParty, continueParty, isPartyGame, privateParty, startParty, tickParty, type PartySecrets } from './partyGames';

interface Secrets {
  spyId?: string;
  location?: string;
  spyRoles?: Record<string, string>;
  dialTarget?: number;
  truths?: Record<string, { cards: string[]; lieIndex: number }>;
  emojiTitle?: string;
  rankSecret?: string[];
  nightRoles?: Record<string, NightRole>;
  medicSave?: string | null;
  wolfTarget?: string | null;
  seerPeek?: Record<string, string>;
  sketchChains?: Record<string, Array<{ playerId: string; kind: 'prompt' | 'draw' | 'guess'; text?: string; strokes?: Stroke[] }>>;
  sketchInbox?: Record<string, { prompt?: string; strokes?: Stroke[]; guess?: string }>;
  blitzDrafts?: Record<string, Record<string, string>>;
}

export class PremiumRuntime {
  play: PlayPublic | null = null;
  secrets: Secrets = {};
  party: PartySecrets = {};
  private turns = {
    rank: new TurnRotation(),
    dial: new TurnRotation(),
    emoji: new TurnRotation(),
  };

  constructor(
    private rng: Rng,
    private familyFilter: () => boolean,
  ) {}

  start(game: GameId, players: Player[], options?: { spyTimerSec?: number; sketchDrawSec?: number; hostId?: string }): string | null {
    this.secrets = {};
    this.party = {};
    const ids = players.map((player) => player.id);
    if (isPartyGame(game)) {
      const started = startParty(game, players, this.rng, this.party);
      this.play = started.play;
      return started.error;
    }
    if (game === 'spy') return this.startSpy(players, options?.hostId ?? ids[0]!, options?.spyTimerSec ?? 480);
    if (game === 'sketch') return this.startSketch(ids, options?.sketchDrawSec ?? 75);
    if (game === 'dial') return this.startDial(ids);
    if (game === 'herd') return this.startHerd();
    if (game === 'guess') return this.startGuess();
    if (game === 'truths') return this.startTruths(ids);
    if (game === 'blitz') return this.startBlitz();
    if (game === 'emoji') return this.startEmoji(ids);
    if (game === 'rank') return this.startRank(ids);
    if (game === 'night') return this.startNight(ids);
    return 'Unknown premium game';
  }

  privateView(playerId: string): PrivateView['play'] {
    const play = this.play;
    if (!play) return undefined;
    if (play.game === 'spy') {
      const isSpy = this.secrets.spyId === playerId;
      return {
        spy: {
          isSpy,
          location: isSpy ? undefined : this.secrets.location,
          role: isSpy ? 'Spy' : (this.secrets.spyRoles?.[playerId] ?? 'Guest'),
        },
      };
    }
    if (play.game === 'sketch') {
      return { sketch: this.secrets.sketchInbox?.[playerId] };
    }
    if (isPartyGame(play.game)) return privateParty(play.game, playerId, play, this.party);
    if (play.game === 'dial') {
      return { dial: { target: play.dial?.clueGiverId === playerId ? this.secrets.dialTarget : undefined } };
    }
    if (play.game === 'truths' && this.secrets.truths?.[playerId]) {
      return { truths: this.secrets.truths[playerId] };
    }
    if (play.game === 'emoji') {
      return { emoji: { title: play.emoji?.clueGiverId === playerId ? this.secrets.emojiTitle : undefined } };
    }
    if (play.game === 'blitz') {
      return { blitz: { answers: this.secrets.blitzDrafts?.[playerId] ?? {} } };
    }
    if (play.game === 'rank') {
      return { rank: { items: play.rank?.items ?? [] } };
    }
    if (play.game === 'night') {
      const role = this.secrets.nightRoles?.[playerId] ?? 'villager';
      const teammates = Object.entries(this.secrets.nightRoles ?? {})
        .filter(([id, value]) => value === 'wolf' && id !== playerId)
        .map(([id]) => id);
      return {
        night: { role, teammates, seerResult: this.secrets.seerPeek?.[playerId] },
        spectator: Boolean(play.night && !play.night.alive.includes(playerId)),
      };
    }
    return undefined;
  }

  apply(actorId: string, payload: PlayPayload, players: Player[], hostId: string): string | null {
    if (!this.play) return 'No game in progress';
    const game = this.play.game;
    if (payload.kind === 'skipTimer') {
      if (actorId !== hostId) return 'Only the host can skip the timer';
      this.expireTimer(players);
      return null;
    }
    if (game === 'spy') return this.applySpy(actorId, payload, players, hostId);
    if (game === 'sketch') return this.applySketch(actorId, payload, players, hostId);
    if (game === 'dial') return this.applyDial(actorId, payload, players);
    if (game === 'herd') return this.applyHerd(actorId, payload, players);
    if (game === 'guess') return this.applyGuess(actorId, payload, players);
    if (game === 'truths') return this.applyTruths(actorId, payload, players);
    if (game === 'blitz') return this.applyBlitz(actorId, payload, players, hostId);
    if (game === 'emoji') return this.applyEmoji(actorId, payload, players);
    if (game === 'rank') return this.applyRank(actorId, payload, players);
    if (game === 'night') return this.applyNight(actorId, payload, players);
    if (isPartyGame(game) && this.play) return applyParty(game, actorId, payload, players, hostId, this.play, this.party, this.rng, this.familyFilter());
    return 'Unknown game';
  }

  tick(now: number, players: Player[]): boolean {
    if (this.play?.game === 'sketch' && (this.play.phase === 'sketch-draw' || this.play.phase === 'sketch-guess')) {
      const graceUntil = this.play.sketch?.graceUntil;
      if (graceUntil && now >= graceUntil) {
        this.fillSketchMissing(players);
        return true;
      }
      if (this.play.timerEndsAt && now >= this.play.timerEndsAt && !graceUntil) {
        if (this.play.sketch) this.play.sketch.graceUntil = now + 2000;
        return true;
      }
    }
    if (this.play && isPartyGame(this.play.game) && tickParty(now, players, this.play, this.party, this.rng)) return true;
    if (!this.play?.timerEndsAt || now < this.play.timerEndsAt) return false;
    this.expireTimer(players);
    return true;
  }

  botAct(bot: Player, players: Player[]): boolean {
    if (!this.play) return false;
    const play = this.play;
    if (play.submittedIds.includes(bot.id) && !play.phase.startsWith('spy-') && play.phase !== 'night-night' && play.phase !== 'truths-vote') {
      return false;
    }
    if (play.game === 'spy') return this.botSpy(bot, players);
    if (play.game === 'sketch') return this.botSketchFix(bot, players);
    if (play.game === 'dial') return this.botDialFix(bot, players);
    if (play.game === 'herd' && play.phase === 'herd-write') {
      this.applyHerd(bot.id, { kind: 'text', text: pickOne(['eggs', 'toast', 'cereal', 'pizza', 'dog', 'blue'], this.rng) }, players);
      return true;
    }
    if (play.game === 'guess' && play.phase === 'guess-write') {
      const answer = GUESS_QUESTIONS.find((item) => item.q === play.guess?.question)?.a ?? 10;
      this.applyGuess(bot.id, { kind: 'number', value: Math.max(0, Math.round(answer * (0.7 + this.rng() * 0.6))) }, players);
      return true;
    }
    if (play.game === 'guess' && play.phase === 'guess-bet' && !play.guess?.bets[bot.id]) {
      const others = players.filter((player) => player.id !== bot.id);
      this.applyGuess(bot.id, { kind: 'vote', targetId: pickOne(others, this.rng).id }, players);
      return true;
    }
    if (play.game === 'truths') return this.botTruths(bot, players);
    if (play.game === 'blitz' && play.phase === 'blitz-write') {
      const letter = play.blitz?.letter ?? 'S';
      const answers: Record<string, string> = {};
      for (const category of play.blitz?.categories ?? []) answers[category] = `${letter.toLowerCase()}${category.split(' ')[0]}`;
      this.applyBlitz(bot.id, { kind: 'answers', answers, done: true }, players, bot.id);
      return true;
    }
    if (play.game === 'emoji') return this.botEmoji(bot, players);
    if (play.game === 'rank') return this.botRankFix(bot, players);
    if (play.game === 'night') return this.botNight(bot, players);
    if (isPartyGame(play.game)) return botParty(bot, players, play, this.party, this.rng, this.familyFilter());
    return false;
  }

  finishScore(players: Player[]): Record<string, number> {
    return this.play?.scoreDeltas ?? Object.fromEntries(players.map((player) => [player.id, 0]));
  }

  private startSpy(players: Player[], hostId: string, timerSec: number): string | null {
    const ids = players.map((player) => player.id);
    const assigned = assignSpy(ids, SPY_LOCATIONS, this.rng);
    this.secrets.spyId = assigned.spyId;
    this.secrets.location = assigned.location;
    this.secrets.spyRoles = assigned.roles;
    const askerId = ids[Math.floor(this.rng() * ids.length)] ?? ids[0]!;
    this.play = {
      game: 'spy',
      phase: 'spy-talk',
      step: 'Step 1 of 3 · Ask questions',
      instruction: 'Ask questions out loud. The spy does not know the location.',
      timerEndsAt: Date.now() + timerSec * 1000,
      submittedIds: [],
      spy: {
        locations: SPY_LOCATIONS.map((item) => item.name),
        askerId,
        accusedIds: [],
        nominatedIds: [],
        nominatorOrder: [hostId, ...ids.filter((id) => id !== hostId)],
        askCount: 0,
      },
    };
    return null;
  }

  private applySpy(actorId: string, payload: PlayPayload, players: Player[], hostId: string): string | null {
    const spy = this.play?.spy;
    if (!this.play || !spy) return 'No spy round';
    const ids = players.map((player) => player.id);

    if (payload.kind === 'spyGuess') {
      if (actorId !== this.secrets.spyId) return 'Only the spy can guess the location';
      if (this.play.phase !== 'spy-talk' && this.play.phase !== 'spy-final') return 'Wait until the vote is over';
      if (!spy.locations.includes(payload.location)) return 'Pick a location from the list';
      spy.spyGuess = payload.location;
      const correct = payload.location === this.secrets.location;
      this.finishSpy(players, { kind: 'spy-guess', correct }, correct ? 'The spy guessed the location.' : 'The spy guessed the wrong location.');
      return null;
    }

    if (this.play.phase === 'spy-talk' && payload.kind === 'spyAsk') {
      if (actorId !== spy.askerId) return 'Wait for your turn to ask';
      if (spy.answeringId) return 'Wait for the answer';
      if (!spyAskTargets(ids, actorId, spy.blockedAskId).includes(payload.to)) return 'You cannot ask that player';
      spy.answeringId = payload.to;
      this.play.instruction = 'Answer out loud, then tap I answered.';
      return null;
    }

    if (this.play.phase === 'spy-talk' && payload.kind === 'spyAnswered') {
      if (actorId !== spy.answeringId) return 'Wait until you are asked';
      spy.blockedAskId = spy.askerId;
      spy.askerId = actorId;
      spy.answeringId = undefined;
      spy.askCount += 1;
      this.play.instruction = 'Ask questions out loud. The spy does not know the location.';
      return null;
    }

    if (this.play.phase === 'spy-talk' && payload.kind === 'spyAccuse') {
      if (spy.accusedIds.includes(actorId)) return 'You already accused someone this round';
      if (payload.targetId === actorId || !ids.includes(payload.targetId)) return 'Pick another player';
      spy.accusedIds = [...spy.accusedIds, actorId];
      spy.remainingMs = Math.max(0, (this.play.timerEndsAt ?? Date.now()) - Date.now());
      spy.paused = true;
      this.play.timerEndsAt = undefined;
      spy.accusation = { accuserId: actorId, suspectId: payload.targetId, votes: {}, final: false };
      this.play.phase = 'spy-accuse';
      this.play.step = 'Step 2 of 3 · Accusation';
      this.play.instruction = 'Vote yes only if everyone should convict. It must be unanimous.';
      return null;
    }

    if ((this.play.phase === 'spy-accuse' || this.play.phase === 'spy-final-vote') && payload.kind === 'spyVote') {
      const accusation = spy.accusation;
      if (!accusation) return 'No accusation right now';
      if (actorId === accusation.suspectId) return 'The accused player does not vote';
      if (accusation.votes[actorId] !== undefined) return 'Vote already locked';
      accusation.votes[actorId] = payload.yes;
      const voters = ids.filter((id) => id !== accusation.suspectId);
      if (voters.every((id) => accusation.votes[id] !== undefined)) this.resolveSpyVote(players);
      return null;
    }

    if (this.play.phase === 'spy-final' && payload.kind === 'spyStartFinal') {
      if (actorId !== hostId) return 'Only the host can start the final accusations';
      this.beginSpyNomination(players);
      return null;
    }

    if (this.play.phase === 'spy-nominate' && payload.kind === 'spyNominate') {
      if (actorId !== spy.nominatorId) return 'Wait for the current nominator';
      if (payload.targetId === actorId || !ids.includes(payload.targetId)) return 'Pick another player';
      spy.nominatedIds = [...spy.nominatedIds, actorId];
      spy.accusation = { accuserId: actorId, suspectId: payload.targetId, votes: {}, final: true };
      this.play.phase = 'spy-final-vote';
      this.play.step = 'Step 2 of 3 · Final accusation';
      this.play.instruction = 'Vote yes only if everyone should convict. It must be unanimous.';
      return null;
    }

    return 'That move is not available now';
  }

  private resolveSpyVote(players: Player[]): void {
    const spy = this.play?.spy;
    const accusation = spy?.accusation;
    if (!this.play || !spy || !accusation) return;
    const voters = players.map((player) => player.id).filter((id) => id !== accusation.suspectId);
    const convicted = voters.every((id) => accusation.votes[id] === true);
    if (convicted) {
      const caught = accusation.suspectId === this.secrets.spyId;
      this.finishSpy(
        players,
        caught ? { kind: 'spy-caught', accuserId: accusation.accuserId } : { kind: 'innocent-convicted' },
        caught ? 'The accused player was the spy.' : 'The accused player was not the spy.',
      );
      return;
    }
    spy.accusation = undefined;
    if (accusation.final) {
      this.beginSpyNomination(players);
      return;
    }
    spy.paused = false;
    this.play.timerEndsAt = Date.now() + (spy.remainingMs ?? 0);
    spy.remainingMs = undefined;
    this.play.phase = 'spy-talk';
    this.play.step = 'Step 1 of 3 · Ask questions';
    this.play.instruction = 'The vote was not unanimous. Questions continue.';
  }

  private beginSpyNomination(players: Player[]): void {
    const spy = this.play?.spy;
    if (!this.play || !spy) return;
    const next = spy.nominatorOrder.find((id) => !spy.nominatedIds.includes(id) && players.some((player) => player.id === id));
    if (!next) {
      this.finishSpy(players, { kind: 'spy-survived' }, 'Nobody was convicted. The spy wins.');
      return;
    }
    spy.nominatorId = next;
    spy.accusation = undefined;
    this.play.phase = 'spy-nominate';
    this.play.step = 'Step 2 of 3 · Final accusation';
    this.play.instruction = 'Nominate one player. A conviction must be unanimous.';
    this.play.timerEndsAt = undefined;
  }

  private finishSpy(players: Player[], outcome: SpyOutcome, instruction: string): void {
    if (!this.play?.spy) return;
    this.play.phase = 'spy-reveal';
    this.play.step = 'Step 3 of 3 · Reveal';
    this.play.instruction = instruction;
    this.play.timerEndsAt = undefined;
    this.play.spy.paused = false;
    this.play.spy.accusation = undefined;
    this.play.spy.spyId = this.secrets.spyId;
    this.play.spy.location = this.secrets.location;
    this.play.spy.roles = { ...(this.secrets.spyRoles ?? {}) };
    this.play.spy.outcome = outcome.kind;
    this.play.scoreDeltas = scoreSpyRound(players.map((player) => player.id), this.secrets.spyId!, outcome);
  }

  private sketchDrawSec = 75;

  private startSketch(ids: string[], drawSec: number): string | null {
    if (ids.length < 4) return 'Need at least 4 players';
    this.sketchDrawSec = drawSec;
    this.secrets.sketchChains = {};
    this.secrets.sketchInbox = {};
    const prompts = takeUnique(SKETCH_PROMPTS, ids.length, (item) => `sketch:${item}`, [], loadRecentPrompts(), this.rng);
    rememberPrompts(prompts.map((prompt) => `sketch:${prompt}`));
    ids.forEach((id, index) => {
      const prompt = prompts[index]!;
      this.secrets.sketchChains![id] = [{ playerId: id, kind: 'prompt', text: prompt }];
      this.secrets.sketchInbox![id] = { prompt };
    });
    this.play = {
      game: 'sketch',
      phase: 'sketch-draw',
      step: 'Step 1 of 3 · Draw',
      instruction: 'Draw your secret prompt. No letters.',
      timerEndsAt: Date.now() + drawSec * 1000,
      submittedIds: [],
      sketch: { turn: 1, maxTurns: sketchStepCount(ids.length), mode: 'draw', votes: {} },
    };
    return null;
  }

  private applySketch(actorId: string, payload: PlayPayload, players: Player[], hostId: string): string | null {
    if (!this.play?.sketch) return 'No sketch round';
    if (this.play.phase === 'sketch-draw' && payload.kind === 'draw') {
      const chainId = this.chainOwner(actorId, players);
      const incoming = simplifyStrokes(payload.strokes);
      if (this.play.submittedIds.includes(actorId)) {
        const chain = this.secrets.sketchChains![chainId]!;
        const last = chain[chain.length - 1];
        if (last?.kind === 'draw' && last.playerId === actorId && strokeWeight(incoming) > strokeWeight(last.strokes ?? [])) {
          last.strokes = incoming;
        }
        return null;
      }
      this.secrets.sketchChains![chainId]!.push({ playerId: actorId, kind: 'draw', strokes: incoming });
      this.play.submittedIds.push(actorId);
      if (this.play.submittedIds.length >= players.length) this.advanceSketch(players);
      return null;
    }
    if (this.play.phase === 'sketch-guess' && payload.kind === 'text') {
      if (this.play.submittedIds.includes(actorId)) return 'Already submitted';
      const chainId = this.chainOwner(actorId, players);
      const text = sanitizeText(payload.text, this.familyFilter()).slice(0, 40) || 'no guess';
      this.secrets.sketchChains![chainId]!.push({ playerId: actorId, kind: 'guess', text });
      this.play.submittedIds.push(actorId);
      if (this.play.submittedIds.length >= players.length) this.advanceSketch(players);
      return null;
    }
    if (this.play.phase === 'sketch-reveal' && payload.kind === 'sketchNext') {
      if (actorId !== hostId) return 'Only the host can advance the reveal';
      this.advanceSketchReveal(players);
      return null;
    }
    if (this.play.phase === 'sketch-vote' && payload.kind === 'vote') {
      if (payload.targetId === actorId) return 'You cannot vote for your own chain';
      if (!players.some((player) => player.id === payload.targetId)) return 'Unknown chain';
      this.play.sketch.votes[actorId] = payload.targetId;
      this.play.submittedIds = Object.keys(this.play.sketch.votes);
      if (this.play.submittedIds.length >= players.length) this.finishSketch(players);
      return null;
    }
    return 'That move is not available now';
  }

  private chainOwner(actorId: string, players: Player[]): string {
    const ids = players.map((player) => player.id);
    const step = (this.play?.sketch?.turn ?? 1) - 1;
    const actorIndex = ids.indexOf(actorId);
    const chainIndex = (actorIndex - step + ids.length * 8) % ids.length;
    return ids[chainIndex]!;
  }

  private fillSketchMissing(players: Player[]): void {
    if (!this.play?.sketch) return;
    for (const player of players) {
      if (this.play.submittedIds.includes(player.id)) continue;
      if (this.play.phase === 'sketch-draw') this.applySketch(player.id, { kind: 'draw', strokes: this.secrets.sketchInbox?.[player.id]?.strokes ?? [] }, players, player.id);
      if (this.play.phase === 'sketch-guess') this.applySketch(player.id, { kind: 'text', text: 'no guess' }, players, player.id);
    }
  }

  private advanceSketch(players: Player[]): void {
    if (!this.play?.sketch) return;
    const sketch = this.play.sketch;
    sketch.graceUntil = undefined;
    if (sketch.turn >= sketch.maxTurns) {
      sketch.chains = players.map((player) => this.secrets.sketchChains![player.id]!);
      sketch.revealChain = 0;
      sketch.revealStep = 0;
      this.play.phase = 'sketch-reveal';
      this.play.step = 'Step 3 of 3 · Reveal chains';
      this.play.instruction = 'Watch each chain, then vote for the funniest one.';
      this.play.timerEndsAt = undefined;
      this.play.submittedIds = [];
      this.secrets.sketchInbox = {};
      return;
    }
    sketch.turn += 1;
    this.play.submittedIds = [];
    const ids = players.map((player) => player.id);
    const step = sketch.turn - 1;
    this.secrets.sketchInbox = {};
    for (let chainIndex = 0; chainIndex < ids.length; chainIndex += 1) {
      const actorId = sketchActorId(ids, chainIndex, step);
      const last = this.secrets.sketchChains![ids[chainIndex]!]!.at(-1)!;
      this.secrets.sketchInbox[actorId] = last.kind === 'draw' ? { strokes: last.strokes } : { prompt: last.text, guess: last.text };
    }
    if (sketchStepKind(step) === 'guess') {
      sketch.mode = 'guess';
      this.play.phase = 'sketch-guess';
      this.play.step = 'Step 2 of 3 · Guess';
      this.play.instruction = 'Look at the drawing and type what you think it is.';
      const guessSec = this.sketchDrawSec <= 15 ? this.sketchDrawSec : Math.min(45, Math.max(30, this.sketchDrawSec - 30));
      this.play.timerEndsAt = Date.now() + guessSec * 1000;
    } else {
      sketch.mode = 'draw';
      this.play.phase = 'sketch-draw';
      this.play.step = 'Step 1 of 3 · Draw';
      this.play.instruction = 'Draw the guess you just received.';
      this.play.timerEndsAt = Date.now() + this.sketchDrawSec * 1000;
    }
  }

  private advanceSketchReveal(players: Player[]): void {
    const sketch = this.play?.sketch;
    if (!this.play || !sketch?.chains) return;
    const chain = sketch.chains[sketch.revealChain ?? 0] ?? [];
    const step = sketch.revealStep ?? 0;
    if (step < chain.length - 1) {
      sketch.revealStep = step + 1;
      return;
    }
    if ((sketch.revealChain ?? 0) < sketch.chains.length - 1) {
      sketch.revealChain = (sketch.revealChain ?? 0) + 1;
      sketch.revealStep = 0;
      return;
    }
    this.play.phase = 'sketch-vote';
    this.play.step = 'Step 3 of 3 · Vote';
    this.play.instruction = 'Vote for the funniest chain.';
    this.play.submittedIds = [];
    void players;
  }

  private finishSketch(players: Player[]): void {
    if (!this.play?.sketch) return;
    const tally: Record<string, number> = {};
    for (const id of players.map((player) => player.id)) tally[id] = 0;
    for (const target of Object.values(this.play.sketch.votes)) tally[target] = (tally[target] ?? 0) + 1;
    this.play.scoreDeltas = Object.fromEntries(players.map((player) => [player.id, (tally[player.id] ?? 0) * 50]));
    this.play.phase = 'sketch-score';
    this.play.instruction = 'Funniest chain wins the round.';
  }

  private startDial(ids: string[]): string | null {
    const card = pickFresh(DIAL_CARDS, (item) => `dial:${item.left}|${item.right}`, [], loadRecentPrompts(), this.rng);
    rememberPrompts([`dial:${card.left}|${card.right}`]);
    const clueGiverId = this.turns.dial.next(ids, this.rng);
    this.secrets.dialTarget = Math.floor(this.rng() * 101);
    this.play = {
      game: 'dial',
      phase: 'dial-clue',
      step: 'Step 1 of 3 · Give a clue',
      instruction: 'The clue-giver sees the needle. Everyone else waits for the clue.',
      submittedIds: [],
      dial: { left: card.left, right: card.right, clueGiverId, guesses: {} },
    };
    return null;
  }

  private applyDial(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    const dial = this.play?.dial;
    if (!this.play || !dial) return 'No dial round';
    if (this.play.phase === 'dial-clue' && payload.kind === 'text') {
      if (actorId !== dial.clueGiverId) return 'Only the clue-giver types now';
      dial.clue = sanitizeText(payload.text, this.familyFilter());
      this.play.phase = 'dial-guess';
      this.play.step = 'Step 2 of 3 · Guess the dial';
      this.play.instruction = 'Drag the needle to where you think the target is.';
      return null;
    }
    if (this.play.phase === 'dial-guess' && payload.kind === 'dial') {
      if (actorId === dial.clueGiverId) return 'The clue-giver does not guess';
      dial.guesses[actorId] = Math.max(0, Math.min(100, Math.round(payload.value)));
      this.play.submittedIds = Object.keys(dial.guesses);
      if (this.play.submittedIds.length >= players.length - 1) {
        dial.target = this.secrets.dialTarget;
        this.play.scoreDeltas = scoreDial(players.map((player) => player.id), dial.clueGiverId, this.secrets.dialTarget!, dial.guesses);
        this.play.phase = 'dial-reveal';
        this.play.step = 'Step 3 of 3 · Reveal';
        this.play.instruction = 'Closer guesses score more. Bullseye is within 5.';
      }
      return null;
    }
    return 'That move is not available now';
  }

  private startHerd(): string | null {
    this.play = {
      game: 'herd',
      phase: 'herd-write',
      step: 'Step 1 of 2 · Answer',
      instruction: 'Type the answer you think most people will also type.',
      submittedIds: [],
      herd: { prompt: (() => { const prompt = pickFresh(HERD_PROMPTS, (item) => `herd:${item}`, [], loadRecentPrompts(), this.rng); rememberPrompts([`herd:${prompt}`]); return prompt; })(), answers: {}, pinkCow: true },
    };
    return null;
  }

  private applyHerd(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    if (!this.play?.herd || payload.kind !== 'text') return 'Type an answer';
    this.play.herd.answers[actorId] = sanitizeText(payload.text, this.familyFilter());
    this.play.submittedIds = Object.keys(this.play.herd.answers);
    if (this.play.submittedIds.length >= players.length) {
      const result = scoreHerd(this.play.herd.answers, this.play.herd.pinkCow);
      this.play.herd.groups = result.groups;
      this.play.scoreDeltas = result.deltas;
      this.play.phase = 'herd-reveal';
      this.play.step = 'Step 2 of 2 · Reveal';
      this.play.instruction = 'Matching the herd scores points. A lone unique answer loses a few.';
    }
    return null;
  }

  private startGuess(): string | null {
    const item = pickFresh(GUESS_QUESTIONS, (entry) => `guess:${entry.q}`, [], loadRecentPrompts(), this.rng);
    rememberPrompts([`guess:${item.q}`]);
    this.play = {
      game: 'guess',
      phase: 'guess-write',
      step: 'Step 1 of 3 · Estimate',
      instruction: 'Type your best number guess. Closest to the real answer wins.',
      submittedIds: [],
      guess: { question: item.q, guesses: {}, bets: {}, rule: 'Closest overall wins. Then bet on whose guess you think is closest.' },
    };
    this.secrets.location = String(item.a);
    return null;
  }

  private applyGuess(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    const guess = this.play?.guess;
    if (!this.play || !guess) return 'No estimate round';
    if (this.play.phase === 'guess-write' && payload.kind === 'number') {
      guess.guesses[actorId] = payload.value;
      this.play.submittedIds = Object.keys(guess.guesses);
      if (this.play.submittedIds.length >= players.length) {
        this.play.phase = 'guess-bet';
        this.play.step = 'Step 2 of 3 · Place a bet';
        this.play.instruction = 'Tap the guess you think is closest to the real number.';
        this.play.submittedIds = [];
      }
      return null;
    }
    if (this.play.phase === 'guess-bet' && payload.kind === 'vote') {
      guess.bets[actorId] = payload.targetId;
      this.play.submittedIds = Object.keys(guess.bets);
      if (this.play.submittedIds.length >= players.length) {
        const item = GUESS_QUESTIONS.find((entry) => entry.q === guess.question)!;
        guess.answer = item.a;
        guess.note = item.note;
        this.play.scoreDeltas = scoreGuesstimate(players.map((player) => player.id), item.a, guess.guesses, guess.bets);
        this.play.phase = 'guess-reveal';
        this.play.step = 'Step 3 of 3 · Reveal';
        this.play.instruction = 'Closest guess scores 100. A correct bet scores 50.';
      }
      return null;
    }
    return 'That move is not available now';
  }

  private startTruths(ids: string[]): string | null {
    this.secrets.truths = {};
    this.play = {
      game: 'truths',
      phase: 'truths-write',
      step: 'Step 1 of 3 · Write',
      instruction: 'Write two true things about you and one lie.',
      submittedIds: [],
      truths: { order: shuffle(ids, this.rng), index: 0, votes: {} },
    };
    return null;
  }

  private applyTruths(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    const truths = this.play?.truths;
    if (!this.play || !truths) return 'No truths round';
    if (this.play.phase === 'truths-write' && payload.kind === 'truths') {
      const cards = shuffle([payload.truths[0], payload.truths[1], payload.lie].map((text) => sanitizeText(text, this.familyFilter())), this.rng);
      this.secrets.truths![actorId] = { cards, lieIndex: cards.indexOf(sanitizeText(payload.lie, this.familyFilter())) };
      this.play.submittedIds = Object.keys(this.secrets.truths!);
      if (this.play.submittedIds.length >= players.length) this.showTruths(players);
      return null;
    }
    if (this.play.phase === 'truths-vote' && payload.kind === 'truthVote') {
      if (actorId === truths.ownerId) return 'Wait while others vote';
      truths.votes[actorId] = payload.index;
      this.play.submittedIds = Object.keys(truths.votes);
      if (this.play.submittedIds.length >= players.length - 1) this.finishTruthsOwner(players);
      return null;
    }
    return 'That move is not available now';
  }

  private showTruths(players: Player[]): void {
    if (!this.play?.truths) return;
    const ownerId = this.play.truths.order[this.play.truths.index]!;
    this.play.phase = 'truths-vote';
    this.play.step = 'Step 2 of 3 · Spot the lie';
    this.play.instruction = 'Read the three statements and tap the lie.';
    this.play.truths.ownerId = ownerId;
    this.play.truths.cards = this.secrets.truths![ownerId]!.cards;
    this.play.truths.votes = {};
    this.play.submittedIds = [];
    void players;
  }

  private finishTruthsOwner(players: Player[]): void {
    if (!this.play?.truths) return;
    const ownerId = this.play.truths.ownerId!;
    const lieIndex = this.secrets.truths![ownerId]!.lieIndex;
    const deltas = scoreTruths(players.map((player) => player.id), ownerId, lieIndex, this.play.truths.votes);
    this.play.scoreDeltas = this.play.scoreDeltas ?? Object.fromEntries(players.map((player) => [player.id, 0]));
    for (const [id, amount] of Object.entries(deltas)) this.play.scoreDeltas[id] = (this.play.scoreDeltas[id] ?? 0) + amount;
    this.play.truths.lieIndex = lieIndex;
    this.play.phase = 'truths-reveal';
    this.play.instruction = 'The lie is revealed. Spotting it scores 100. Fooling someone scores 50.';
  }

  nextTruths(players: Player[]): void {
    if (!this.play?.truths) return;
    if (this.play.truths.index + 1 >= this.play.truths.order.length) {
      this.play.phase = 'truths-score';
      this.play.step = 'Step 3 of 3 · Scores';
      return;
    }
    this.play.truths.index += 1;
    this.play.truths.lieIndex = undefined;
    this.showTruths(players);
  }

  private startBlitz(): string | null {
    this.play = {
      game: 'blitz',
      phase: 'blitz-write',
      step: 'Step 1 of 3 · Write answers',
      instruction: 'Fill as many categories as you can with words that start with the letter.',
      timerEndsAt: Date.now() + 60000,
      submittedIds: [],
      blitz: {
        letter: pickOne(BLITZ_LETTERS, this.rng),
        categories: shuffle(BLITZ_CATEGORIES, this.rng).slice(0, 5),
        answers: {},
        vetoes: {},
      },
    };
    this.secrets.blitzDrafts = {};
    return null;
  }

  private applyBlitz(actorId: string, payload: PlayPayload, players: Player[], hostId: string): string | null {
    const blitz = this.play?.blitz;
    if (!this.play || !blitz) return 'No blitz round';
    if (this.play.phase === 'blitz-write' && payload.kind === 'answers') {
      const clean: Record<string, string> = {};
      for (const category of blitz.categories) {
        clean[category] = sanitizeText(payload.answers[category] ?? '', this.familyFilter()).slice(0, 40);
      }
      this.secrets.blitzDrafts = { ...(this.secrets.blitzDrafts ?? {}), [actorId]: clean };
      if (payload.done && !this.play.submittedIds.includes(actorId)) this.play.submittedIds = [...this.play.submittedIds, actorId];
      if (this.play.submittedIds.length >= players.length) this.openBlitzReview(players);
      return null;
    }
    if ((this.play.phase === 'blitz-review' || this.play.phase === 'blitz-reveal') && payload.kind === 'veto') {
      if (actorId !== hostId) return 'Only the host can throw out an answer';
      if (this.play.phase === 'blitz-reveal') return 'Scores are locked';
      const current = blitz.vetoes[payload.playerId] ?? [];
      blitz.vetoes[payload.playerId] = current.includes(payload.category)
        ? current.filter((category) => category !== payload.category)
        : [...current, payload.category];
      this.play.scoreDeltas = scoreBlitz(players.map((player) => player.id), blitz.answers, blitz.vetoes, blitz.letter);
      return null;
    }
    return 'That move is not available now';
  }

  private openBlitzReview(players: Player[]): void {
    if (!this.play?.blitz) return;
    this.play.blitz.answers = { ...(this.secrets.blitzDrafts ?? {}) };
    this.play.scoreDeltas = scoreBlitz(
      players.map((player) => player.id),
      this.play.blitz.answers,
      this.play.blitz.vetoes,
      this.play.blitz.letter,
    );
    this.play.phase = 'blitz-review';
    this.play.step = 'Step 2 of 3 · Check answers';
    this.play.instruction = 'Host: tap an answer to throw it out. Tap again to restore it.';
    this.play.timerEndsAt = undefined;
  }

  finishBlitz(players: Player[]): void {
    if (!this.play?.blitz) return;
    this.play.scoreDeltas = scoreBlitz(players.map((player) => player.id), this.play.blitz.answers, this.play.blitz.vetoes, this.play.blitz.letter);
    this.play.phase = 'blitz-reveal';
    this.play.step = 'Step 3 of 3 · Scores locked';
    this.play.instruction = 'Scores are locked. Unique answers score 100. Alliteration scores 200.';
  }

  private startEmoji(ids: string[]): string | null {
    const item = pickFresh(EMOJI_TITLES, (entry) => `emoji:${entry.title}`, [], loadRecentPrompts(), this.rng);
    rememberPrompts([`emoji:${item.title}`]);
    this.secrets.emojiTitle = item.title;
    this.play = {
      game: 'emoji',
      phase: 'emoji-clue',
      step: 'Step 1 of 3 · Make a clue',
      instruction: 'The clue-giver builds an emoji clue. Everyone else waits.',
      submittedIds: [],
      emoji: { category: item.cat, clueGiverId: this.turns.emoji.next(ids, this.rng), emojis: [], guesses: {}, solvedIds: [] },
    };
    return null;
  }

  private applyEmoji(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    const emoji = this.play?.emoji;
    if (!this.play || !emoji) return 'No emoji round';
    if (this.play.phase === 'emoji-clue' && payload.kind === 'emoji') {
      if (actorId !== emoji.clueGiverId) return 'Only the clue-giver picks emojis';
      emoji.emojis = payload.emojis.slice(0, 8);
      this.play.phase = 'emoji-guess';
      this.play.step = 'Step 2 of 3 · Guess';
      this.play.instruction = 'Type the title as fast as you can. Close spellings count.';
      this.play.timerEndsAt = Date.now() + 45000;
      (this.play as PlayPublic & { startedAt?: number }).startedAt = Date.now();
      return null;
    }
    if (this.play.phase === 'emoji-guess' && payload.kind === 'text') {
      if (actorId === emoji.clueGiverId) return 'The clue-giver waits';
      emoji.guesses[actorId] = sanitizeText(payload.text, this.familyFilter());
      if (fuzzyMatch(payload.text, this.secrets.emojiTitle ?? '')) emoji.solvedIds.push(actorId);
      this.play.submittedIds = Object.keys(emoji.guesses);
      if (this.play.submittedIds.length >= players.length - 1) this.finishEmoji(players);
      return null;
    }
    return 'That move is not available now';
  }

  private finishEmoji(players: Player[]): void {
    if (!this.play?.emoji) return;
    const started = (this.play as PlayPublic & { startedAt?: number }).startedAt ?? Date.now();
    const guesses = Object.fromEntries(Object.entries(this.play.emoji.guesses).map(([id, text]) => [id, { text, at: Date.now() }]));
    this.play.emoji.title = this.secrets.emojiTitle;
    this.play.scoreDeltas = scoreEmoji(players.map((player) => player.id), this.play.emoji.clueGiverId, this.secrets.emojiTitle!, guesses, started);
    this.play.phase = 'emoji-reveal';
    this.play.step = 'Step 3 of 3 · Reveal';
    this.play.instruction = 'Faster correct guesses score more. The clue-giver scores when people get it.';
    this.play.timerEndsAt = undefined;
  }

  private startRank(ids: string[]): string | null {
    const list = pickFresh(RANK_LISTS, (entry) => `rank:${entry.criterion}`, [], loadRecentPrompts(), this.rng);
    rememberPrompts([`rank:${list.criterion}`]);
    this.play = {
      game: 'rank',
      phase: 'rank-set',
      step: 'Step 1 of 3 · Rank secretly',
      instruction: 'The ranker drags the items into their secret order.',
      submittedIds: [],
      rank: { criterion: list.criterion, items: list.items, rankerId: this.turns.rank.next(ids, this.rng), guesses: {} },
    };
    return null;
  }

  private applyRank(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    const rank = this.play?.rank;
    if (!this.play || !rank || payload.kind !== 'rank') return 'Submit a ranking';
    if (this.play.phase === 'rank-set') {
      if (actorId !== rank.rankerId) return 'Only the ranker goes first';
      this.secrets.rankSecret = payload.order;
      this.play.phase = 'rank-guess';
      this.play.step = 'Step 2 of 3 · Guess the order';
      this.play.instruction = 'Drag the items into the order you think the ranker chose.';
      return null;
    }
    if (this.play.phase === 'rank-guess') {
      if (actorId === rank.rankerId) return 'The ranker waits';
      rank.guesses[actorId] = payload.order;
      this.play.submittedIds = Object.keys(rank.guesses);
      if (this.play.submittedIds.length >= players.length - 1) {
        rank.secret = this.secrets.rankSecret;
        this.play.scoreDeltas = scoreRankRound(players.map((player) => player.id), rank.rankerId, this.secrets.rankSecret!, rank.guesses);
        this.play.phase = 'rank-reveal';
        this.play.step = 'Step 3 of 3 · Reveal';
        const rankerName = players.find((player) => player.id === rank.rankerId)?.name ?? 'the ranker';
        this.play.instruction = `See how well everyone knows ${rankerName}. Green = right spot, red = wrong spot.`;
      }
      return null;
    }
    return 'That move is not available now';
  }

  private startNight(ids: string[]): string | null {
    this.secrets.nightRoles = assignNightRoles(ids, this.rng);
    this.secrets.seerPeek = {};
    this.secrets.medicSave = null;
    this.secrets.wolfTarget = null;
    this.play = {
      game: 'night',
      phase: 'night-reveal',
      step: 'Step 1 of 4 · Secret role',
      instruction: 'Hold to see your role. Do not show anyone.',
      submittedIds: [],
      night: { day: 1, alive: [...ids], dead: [], votes: {}, actedIds: [] },
    };
    return null;
  }

  private applyNight(actorId: string, payload: PlayPayload, players: Player[]): string | null {
    const night = this.play?.night;
    if (!this.play || !night) return 'No night round';
    if (this.play.phase === 'night-reveal' && (payload.kind === 'dummy' || payload.kind === 'choice')) {
      if (!night.actedIds.includes(actorId)) night.actedIds.push(actorId);
      this.play.submittedIds = night.actedIds;
      if (night.actedIds.length >= players.length) this.beginNightActions();
      return null;
    }
    if (this.play.phase === 'night-night') {
      if (!night.alive.includes(actorId)) return 'Spectators watch';
      const role = this.secrets.nightRoles?.[actorId];
      if (payload.kind === 'night' || payload.kind === 'dummy') {
        if (role === 'wolf' && payload.kind === 'night') this.secrets.wolfTarget = payload.targetId;
        if (role === 'medic' && payload.kind === 'night') this.secrets.medicSave = payload.targetId;
        if (role === 'seer' && payload.kind === 'night') {
          this.secrets.seerPeek![actorId] = this.secrets.nightRoles?.[payload.targetId] === 'wolf' ? 'Werewolf' : 'Not a werewolf';
        }
        if (!night.actedIds.includes(actorId)) night.actedIds.push(actorId);
        this.play.submittedIds = night.actedIds;
        if (night.alive.every((id) => night.actedIds.includes(id))) this.resolveNight(players);
      }
      return null;
    }
    if (this.play.phase === 'night-vote' && payload.kind === 'vote') {
      if (!night.alive.includes(actorId)) return 'Spectators watch';
      if (payload.targetId === actorId) return 'You cannot vote for yourself';
      if (!night.alive.includes(payload.targetId)) return 'Pick someone still in the game';
      night.votes[actorId] = payload.targetId;
      this.play.submittedIds = Object.keys(night.votes);
      if (night.alive.every((id) => night.votes[id])) this.resolveDayVote(players);
      return null;
    }
    return 'That move is not available now';
  }

  beginNightActions(): void {
    if (!this.play?.night) return;
    this.play.phase = 'night-night';
    this.play.step = 'Step 2 of 4 · Night';
    this.play.instruction = 'Do your secret night action. Villagers tap the moon so nobody can tell roles.';
    this.play.night.actedIds = [];
    this.play.submittedIds = [];
  }

  private resolveNight(players: Player[]): void {
    if (!this.play?.night) return;
    const night = this.play.night;
    const target = this.secrets.wolfTarget;
    if (target && target !== this.secrets.medicSave && night.alive.includes(target)) {
      night.alive = night.alive.filter((id) => id !== target);
      night.dead.push(target);
      night.announcement = `${players.find((player) => player.id === target)?.name ?? 'Someone'} was eliminated overnight.`;
    } else {
      night.announcement = 'The village wakes up. Everyone is still here.';
    }
    this.checkNightWin(players);
    if (night.winner) return;
    this.play.phase = 'night-day';
    this.play.step = 'Step 3 of 4 · Day';
    this.play.instruction = 'Talk it out. Then vote to eliminate one player.';
    this.play.timerEndsAt = Date.now() + 45000;
  }

  beginDayVote(): void {
    if (!this.play?.night) return;
    this.play.phase = 'night-vote';
    this.play.instruction = 'Vote for who you think is a werewolf.';
    this.play.night.votes = {};
    this.play.submittedIds = [];
    this.play.timerEndsAt = undefined;
  }

  private resolveDayVote(players: Player[]): void {
    if (!this.play?.night) return;
    const night = this.play.night;
    const out = majorityVote(night.votes, night.alive);
    if (out) {
      night.alive = night.alive.filter((id) => id !== out);
      night.dead.push(out);
      night.announcement = `${players.find((player) => player.id === out)?.name ?? 'Someone'} was voted out.`;
    } else {
      night.announcement = 'The vote tied. Nobody was eliminated.';
    }
    this.checkNightWin(players);
    if (night.winner) return;
    night.day += 1;
    this.secrets.wolfTarget = null;
    this.secrets.medicSave = null;
    this.beginNightActions();
  }

  private checkNightWin(players: Player[]): void {
    if (!this.play?.night) return;
    const winner = nightWinner(this.play.night.alive, this.secrets.nightRoles ?? {});
    if (!winner) return;
    this.play.night.winner = winner;
    this.play.phase = 'night-reveal-end';
    this.play.step = 'Step 4 of 4 · Reveal';
    this.play.instruction = winner === 'wolves' ? 'The werewolves took over the village.' : 'The village found every werewolf.';
    this.play.scoreDeltas = scoreNight(players.map((player) => player.id), this.secrets.nightRoles ?? {}, winner);
    this.play.timerEndsAt = undefined;
  }

  private expireTimer(players: Player[]): void {
    if (!this.play) return;
    if (isPartyGame(this.play.game)) {
      this.play.timerEndsAt = Date.now() - 1;
      tickParty(Date.now(), players, this.play, this.party, this.rng);
      return;
    }
    if (this.play.game === 'spy' && this.play.phase === 'spy-talk') {
      this.play.phase = 'spy-final';
      this.play.step = 'Step 2 of 3 · Time is up';
      this.play.instruction = 'Time is up. The spy may still guess. Then final accusations begin.';
      this.play.timerEndsAt = undefined;
      if (this.play.spy) this.play.spy.paused = false;
    }
    if (this.play.game === 'blitz' && this.play.phase === 'blitz-write') this.openBlitzReview(players);
    if (this.play.game === 'emoji' && this.play.phase === 'emoji-guess') this.finishEmoji(players);
    if (this.play.game === 'night' && this.play.phase === 'night-day') this.beginDayVote();
  }

  continue(players: Player[]): void {
    if (!this.play) return;
    if (this.play.phase === 'truths-reveal') this.nextTruths(players);
    if (this.play.phase === 'sketch-reveal') this.advanceSketchReveal(players);
    if (this.play.phase === 'blitz-review') this.finishBlitz(players);
    if (this.play.phase === 'night-day') this.beginDayVote();
    if (this.play.phase === 'spy-final') this.applySpy(players.find((player) => player.isHost)?.id ?? players[0]!.id, { kind: 'spyStartFinal' }, players, players.find((player) => player.isHost)?.id ?? players[0]!.id);
    if (isPartyGame(this.play.game)) continueParty(players.find((player) => player.isHost)?.id ?? players[0]!.id, players.find((player) => player.isHost)?.id ?? players[0]!.id, players, this.play, this.party, this.rng);
  }

  private botSpy(bot: Player, players: Player[]): boolean {
    const spy = this.play?.spy;
    if (!spy || !this.play) return false;
    const hostId = players.find((player) => player.isHost)?.id ?? players[0]!.id;
    if (this.play.phase === 'spy-talk') {
      if (bot.id === this.secrets.spyId && spy.askCount >= 6 && this.rng() < 0.12) {
        const guess = this.rng() < 0.45 ? this.secrets.location! : pickOne(spy.locations, this.rng);
        this.applySpy(bot.id, { kind: 'spyGuess', location: guess }, players, hostId);
        return true;
      }
      if (spy.answeringId === bot.id) {
        this.applySpy(bot.id, { kind: 'spyAnswered' }, players, hostId);
        return true;
      }
      if (spy.askerId === bot.id && !spy.answeringId) {
        const targets = spyAskTargets(players.map((player) => player.id), bot.id, spy.blockedAskId);
        if (!targets.length) return false;
        this.applySpy(bot.id, { kind: 'spyAsk', to: pickOne(targets, this.rng) }, players, hostId);
        return true;
      }
    }
    if ((this.play.phase === 'spy-accuse' || this.play.phase === 'spy-final-vote') && spy.accusation && bot.id !== spy.accusation.suspectId && spy.accusation.votes[bot.id] === undefined) {
      const yes = spy.accusation.suspectId === this.secrets.spyId;
      this.applySpy(bot.id, { kind: 'spyVote', yes }, players, hostId);
      return true;
    }
    if (this.play.phase === 'spy-nominate' && spy.nominatorId === bot.id) {
      const others = players.filter((player) => player.id !== bot.id);
      const target = bot.id === this.secrets.spyId ? pickOne(others, this.rng) : (others.find((player) => player.id === this.secrets.spyId) ?? pickOne(others, this.rng));
      this.applySpy(bot.id, { kind: 'spyNominate', targetId: target.id }, players, hostId);
      return true;
    }
    return false;
  }

  botSketchFix(bot: Player, players: Player[]): boolean {
    if (!this.play?.sketch || this.play.submittedIds.includes(bot.id)) return false;
    if (this.play.phase === 'sketch-draw') {
      this.applySketch(bot.id, { kind: 'draw', strokes: botDoodle(this.rng) }, players, bot.id);
      return true;
    }
    if (this.play.phase === 'sketch-guess') {
      this.applySketch(bot.id, { kind: 'text', text: pickOne(['a weird animal', 'looks like pizza', 'maybe a robot', 'is that a hat'], this.rng) }, players, bot.id);
      return true;
    }
    if (this.play.phase === 'sketch-vote') {
      const others = players.filter((player) => player.id !== bot.id);
      this.applySketch(bot.id, { kind: 'vote', targetId: pickOne(others, this.rng).id }, players, bot.id);
      return true;
    }
    return false;
  }

  botDialFix(bot: Player, players: Player[]): boolean {
    const dial = this.play?.dial;
    if (!dial || !this.play) return false;
    if (this.play.phase === 'dial-clue' && bot.id === dial.clueGiverId && !dial.clue) {
      this.applyDial(bot.id, { kind: 'text', text: pickOne(['weeknight energy', 'a little extra', 'Sunday morning'], this.rng) }, players);
      return true;
    }
    if (this.play.phase === 'dial-guess' && bot.id !== dial.clueGiverId && dial.guesses[bot.id] === undefined) {
      this.applyDial(bot.id, { kind: 'dial', value: Math.floor(this.rng() * 101) }, players);
      return true;
    }
    return false;
  }

  private botTruths(bot: Player, players: Player[]): boolean {
    if (!this.play?.truths) return false;
    if (this.play.phase === 'truths-write' && !this.secrets.truths?.[bot.id]) {
      const set = pickOne(BOT_TRUTHS, this.rng);
      this.applyTruths(bot.id, { kind: 'truths', truths: [set.truths[0]!, set.truths[1]!], lie: set.lie }, players);
      return true;
    }
    if (this.play.phase === 'truths-vote' && bot.id !== this.play.truths.ownerId && this.play.truths.votes[bot.id] === undefined) {
      this.applyTruths(bot.id, { kind: 'truthVote', index: Math.floor(this.rng() * 3) }, players);
      return true;
    }
    return false;
  }

  private botEmoji(bot: Player, players: Player[]): boolean {
    const emoji = this.play?.emoji;
    if (!emoji || !this.play) return false;
    if (this.play.phase === 'emoji-clue' && bot.id === emoji.clueGiverId && emoji.emojis.length === 0) {
      this.applyEmoji(bot.id, { kind: 'emoji', emojis: ['🎬', '🔥', '😂'] }, players);
      return true;
    }
    if (this.play.phase === 'emoji-guess' && bot.id !== emoji.clueGiverId && !emoji.guesses[bot.id]) {
      const title = this.rng() > 0.55 ? this.secrets.emojiTitle ?? 'pizza party' : pickOne(['movie night', 'the office', 'frozen'], this.rng);
      this.applyEmoji(bot.id, { kind: 'text', text: title }, players);
      return true;
    }
    return false;
  }

  botRankFix(bot: Player, players: Player[]): boolean {
    const rank = this.play?.rank;
    if (!rank || !this.play) return false;
    const order = shuffle(rank.items, this.rng);
    if (this.play.phase === 'rank-set' && bot.id === rank.rankerId && !this.secrets.rankSecret) {
      this.applyRank(bot.id, { kind: 'rank', order }, players);
      return true;
    }
    if (this.play.phase === 'rank-guess' && bot.id !== rank.rankerId && !rank.guesses[bot.id]) {
      this.applyRank(bot.id, { kind: 'rank', order }, players);
      return true;
    }
    return false;
  }

  private botNight(bot: Player, players: Player[]): boolean {
    const night = this.play?.night;
    if (!night || !this.play) return false;
    if (this.play.phase === 'night-reveal' && !night.actedIds.includes(bot.id)) {
      this.applyNight(bot.id, { kind: 'dummy' }, players);
      return true;
    }
    if (this.play.phase === 'night-night' && night.alive.includes(bot.id) && !night.actedIds.includes(bot.id)) {
      const role = this.secrets.nightRoles?.[bot.id];
      const targets = night.alive.filter((id) => id !== bot.id);
      if (role === 'villager') this.applyNight(bot.id, { kind: 'dummy' }, players);
      else this.applyNight(bot.id, { kind: 'night', targetId: pickOne(targets, this.rng) }, players);
      return true;
    }
    if (this.play.phase === 'night-vote' && night.alive.includes(bot.id) && !night.votes[bot.id]) {
      this.applyNight(bot.id, { kind: 'vote', targetId: pickOne(night.alive.filter((id) => id !== bot.id), this.rng) }, players);
      return true;
    }
    return false;
  }
}

function botDoodle(rng: Rng): Stroke[] {
  const color = pickOne(['#ff5a6a', '#ffc857', '#5dffb0'], rng);
  const points: Array<[number, number]> = [];
  for (let i = 0; i < 16; i += 1) {
    const t = (i / 16) * Math.PI * 2;
    points.push([300 + Math.cos(t) * 120, 280 + Math.sin(t) * 90]);
  }
  return [
    { color, points },
    { color: '#f6f3ea', points: [[180, 460], [420, 460], [300, 560], [180, 460]] },
  ];
}
