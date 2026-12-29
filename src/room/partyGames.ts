import { CIPHER_WORDS, FACEOFF_PROMPTS, FOREHEAD_DECKS, ONE_CLUE_WORDS } from '../games/partyContent';
import { assignHandsRoles, buildCipherKey, cancelledClueIds, faceoffPairs, handsWinner, majorityTarget, stemClue } from '../games/partyLogic';
import { loadRecentPrompts, pickFresh, rememberPrompts, takeUnique } from '../promptMemory';
import { pickOne, shuffle, type Rng } from '../rng';
import { sanitizeText } from '../profanity';
import type { GameId, PlayPayload, PlayPublic, Player, PrivateView } from '../types';

export interface PartySecrets {
  foreheadDeck?: string[];
  foreheadIndex?: number;
  foreheadScores?: Record<string, number>;
  faceoffScores?: Record<string, number>;
  faceoffPrompts?: string[];
  faceoffAnswers?: Record<string, Record<string, string>>;
  faceoffAuthors?: Record<string, string[]>;
  handsRoles?: Record<string, 'mafia' | 'detective' | 'doctor' | 'villager'>;
  handsNight?: Record<string, string>;
  cipherKey?: Record<string, string>;
  oneclueWord?: string;
  oneclueClues?: Record<string, string>;
}

export function isPartyGame(game: GameId): boolean {
  return game === 'forehead' || game === 'faceoff' || game === 'hands' || game === 'cipher' || game === 'oneclue';
}

export function startParty(game: GameId, players: Player[], rng: Rng, secrets: PartySecrets): { play: PlayPublic | null; error: string | null } {
  const ids = players.map((player) => player.id);
  if (game === 'forehead') {
    if (ids.length < 2) return { play: null, error: 'Need at least 2 players' };
    const deckName = pickOne(Object.keys(FOREHEAD_DECKS), rng);
    secrets.foreheadDeck = shuffle(FOREHEAD_DECKS[deckName] ?? [], rng);
    secrets.foreheadIndex = 0;
    return {
      error: null,
      play: {
        game,
        phase: 'forehead-play',
        step: 'Forehead Guess',
        instruction: 'Guesser holds the phone on their forehead. Everyone else shouts clues.',
        timerEndsAt: Date.now() + 60000,
        submittedIds: [],
        forehead: { guesserId: ids[0]!, deck: deckName, word: secrets.foreheadDeck[0], got: 0, passed: 0, turn: 1, turns: ids.length },
      },
    };
  }
  if (game === 'faceoff') {
    if (ids.length < 3 || ids.length > 8) return { play: null, error: 'Funny Face-Off needs 3 to 8 players' };
    return { error: null, play: startFaceoffRound(ids, 1, rng, secrets) };
  }
  if (game === 'hands') {
    if (ids.length < 5) return { play: null, error: 'Need at least 5 players' };
    secrets.handsRoles = assignHandsRoles(ids, rng);
    secrets.handsNight = {};
    return {
      error: null,
      play: {
        game,
        phase: 'hands-night',
        step: 'Night 1',
        instruction: 'Hold to see your role, then tap. Everyone taps so nobody is singled out.',
        submittedIds: [],
        hands: { day: 1, alive: ids, out: [], votes: {}, actedIds: [] },
      },
    };
  }
  if (game === 'cipher') {
    if (ids.length < 4) return { play: null, error: 'Need at least 4 players' };
    const shuffled = shuffle(ids, rng);
    const teams: Record<string, 'red' | 'blue'> = {};
    shuffled.forEach((id, index) => {
      teams[id] = index % 2 === 0 ? 'red' : 'blue';
    });
    const red = shuffled.filter((id) => teams[id] === 'red');
    const blue = shuffled.filter((id) => teams[id] === 'blue');
    const start = rng() < 0.5 ? 'red' : 'blue';
    const key = buildCipherKey(CIPHER_WORDS, start, rng);
    secrets.cipherKey = Object.fromEntries(key.map((item) => [item.word, item.color]));
    rememberPrompts(key.map((item) => `cipher:${item.word}`));
    return {
      error: null,
      play: {
        game,
        phase: 'cipher-clue',
        step: 'Team Cipher',
        instruction: 'The captain gives a one-word clue and a number.',
        submittedIds: [],
        cipher: {
          words: key.map((item) => item.word),
          revealed: {},
          turn: start,
          guessesLeft: 0,
          captainIds: { red: red[0]!, blue: blue[0]! },
          teams,
          log: [`${start === 'red' ? 'Red' : 'Blue'} starts.`],
        },
      },
    };
  }
  if (game === 'oneclue') {
    if (ids.length < 3) return { play: null, error: 'Need at least 3 players' };
    return { error: null, play: startOneClue(ids, 1, 0, rng, secrets) };
  }
  return { play: null, error: 'Unknown party game' };
}

function startFaceoffRound(ids: string[], round: number, rng: Rng, secrets: PartySecrets): PlayPublic {
  if (round >= 3) {
    const prompt = pickFresh(FACEOFF_PROMPTS, (item) => `faceoff:${item}`, [], loadRecentPrompts(), rng);
    rememberPrompts([`faceoff:${prompt}`]);
    secrets.faceoffPrompts = [prompt];
    secrets.faceoffAnswers = {};
    secrets.faceoffAuthors = { [prompt]: ids };
    return {
      game: 'faceoff',
      phase: 'faceoff-write',
      step: 'Round 3 of 3 · Everyone answers',
      instruction: prompt,
      timerEndsAt: Date.now() + 60000,
      submittedIds: [],
      faceoff: { round, prompt, promptIndex: 0, promptCount: 1, votes: {} },
    };
  }
  const prompts = takeUnique(FACEOFF_PROMPTS, ids.length, (item) => `faceoff:${item}`, [], loadRecentPrompts(), rng);
  rememberPrompts(prompts.map((prompt) => `faceoff:${prompt}`));
  const pairs = faceoffPairs(ids, rng);
  secrets.faceoffPrompts = prompts;
  secrets.faceoffAnswers = {};
  secrets.faceoffAuthors = Object.fromEntries(prompts.map((prompt, index) => [prompt, pairs[index]!]));
  return {
    game: 'faceoff',
    phase: 'faceoff-write',
    step: `Round ${round} of 3 · Write`,
    instruction: 'Answer both of your prompts. Funny and specific wins.',
    timerEndsAt: Date.now() + 75000,
    submittedIds: [],
    faceoff: { round, promptIndex: 0, promptCount: prompts.length, votes: {} },
  };
}

function startOneClue(ids: string[], round: number, teamScore: number, rng: Rng, secrets: PartySecrets): PlayPublic {
  const word = pickFresh(ONE_CLUE_WORDS, (item) => `oneclue:${item}`, [], loadRecentPrompts(), rng);
  rememberPrompts([`oneclue:${word}`]);
  secrets.oneclueWord = word;
  secrets.oneclueClues = {};
  return {
    game: 'oneclue',
    phase: 'oneclue-write',
    step: `Card ${round} of 13`,
    instruction: 'Write one clue word. Matching clues get cancelled.',
    timerEndsAt: Date.now() + 45000,
    submittedIds: [],
    oneclue: { round, maxRounds: 13, guesserId: ids[(round - 1) % ids.length]!, clues: {}, cancelled: [], teamScore },
  };
}

export function privateParty(game: GameId, playerId: string, play: PlayPublic, secrets: PartySecrets): PrivateView['play'] {
  if (game === 'forehead') {
    const guesser = play.forehead?.guesserId === playerId;
    return { forehead: { guesser, word: play.forehead?.word } };
  }
  if (game === 'faceoff') {
    const prompts = (secrets.faceoffPrompts ?? []).filter((prompt) => (secrets.faceoffAuthors?.[prompt] ?? []).includes(playerId));
    return { faceoff: { prompts } };
  }
  if (game === 'hands') {
    const role = secrets.handsRoles?.[playerId] ?? 'villager';
    const teammates = Object.entries(secrets.handsRoles ?? {})
      .filter(([id, value]) => value === 'mafia' && id !== playerId)
      .map(([id]) => id);
    return { hands: { role, teammates: role === 'mafia' ? teammates : [] }, spectator: Boolean(play.hands && !play.hands.alive.includes(playerId)) };
  }
  if (game === 'cipher') {
    const team = play.cipher?.teams[playerId] ?? 'red';
    const captain = play.cipher?.captainIds[team] === playerId;
    return { cipher: { team, captain, key: captain ? secrets.cipherKey : undefined } };
  }
  if (game === 'oneclue') {
    const guesser = play.oneclue?.guesserId === playerId;
    return { oneclue: { guesser, word: guesser ? undefined : secrets.oneclueWord } };
  }
  return undefined;
}

export function applyParty(game: GameId, actorId: string, payload: PlayPayload, players: Player[], hostId: string, play: PlayPublic, secrets: PartySecrets, rng: Rng, family: boolean): string | null {
  if (game === 'forehead') return applyForehead(actorId, payload, players, play, secrets);
  if (game === 'faceoff') return applyFaceoff(actorId, payload, players, hostId, play, secrets, rng, family);
  if (game === 'hands') return applyHands(actorId, payload, players, play, secrets);
  if (game === 'cipher') return applyCipher(actorId, payload, players, play, secrets, family);
  if (game === 'oneclue') return applyOneClue(actorId, payload, players, hostId, play, secrets, rng, family);
  return 'Unknown party game';
}

function applyForehead(actorId: string, payload: PlayPayload, _players: Player[], play: PlayPublic, secrets: PartySecrets): string | null {
  if (play.phase !== 'forehead-play' || !play.forehead) return 'Not guessing now';
  if (actorId !== play.forehead.guesserId) return 'Only the guesser taps';
  if (payload.kind !== 'forehead') return 'Tap Got it or Pass';
  secrets.foreheadScores = secrets.foreheadScores ?? {};
  if (payload.action === 'got') {
    play.forehead.got += 1;
    secrets.foreheadScores[actorId] = (secrets.foreheadScores[actorId] ?? 0) + 100;
  } else play.forehead.passed += 1;
  secrets.foreheadIndex = (secrets.foreheadIndex ?? 0) + 1;
  const deck = secrets.foreheadDeck ?? [];
  play.forehead.word = deck[secrets.foreheadIndex % Math.max(1, deck.length)];
  return null;
}

function nextForehead(players: Player[], play: PlayPublic, secrets: PartySecrets): void {
  if (!play.forehead) return;
  const ids = players.map((player) => player.id);
  const index = ids.indexOf(play.forehead.guesserId);
  if (index + 1 >= ids.length) {
    play.phase = 'forehead-score';
    play.step = 'Scores';
    play.instruction = 'Forehead Guess is over.';
    play.timerEndsAt = undefined;
    play.scoreDeltas = Object.fromEntries(players.map((player) => [player.id, secrets.foreheadScores?.[player.id] ?? 0]));
    return;
  }
  play.forehead.guesserId = ids[index + 1]!;
  play.forehead.turn += 1;
  play.forehead.got = 0;
  play.forehead.passed = 0;
  secrets.foreheadIndex = 0;
  play.forehead.word = secrets.foreheadDeck?.[0];
  play.timerEndsAt = Date.now() + 60000;
  play.submittedIds = [];
}

function applyFaceoff(actorId: string, payload: PlayPayload, players: Player[], hostId: string, play: PlayPublic, secrets: PartySecrets, rng: Rng, family: boolean): string | null {
  if (!play.faceoff) return 'No face-off';
  if (play.phase === 'faceoff-write' && payload.kind === 'faceoff') {
    if (play.submittedIds.includes(actorId)) return 'Already submitted';
    const prompts = privateParty('faceoff', actorId, play, secrets)?.faceoff?.prompts ?? [];
    const answers: Record<string, string> = {};
    for (const prompt of prompts) {
      const text = sanitizeText((payload.answers[prompt] ?? '').trim(), family).slice(0, 80);
      if (!text) return 'Answer every prompt';
      answers[prompt] = text;
    }
    secrets.faceoffAnswers![actorId] = answers;
    play.submittedIds.push(actorId);
    if (play.submittedIds.length >= players.length) openFaceoffReveal(play, secrets);
    return null;
  }
  if (play.phase === 'faceoff-vote' && payload.kind === 'vote') {
    const authors = secrets.faceoffAuthors?.[play.faceoff.prompt ?? ''] ?? [];
    if (play.faceoff.round < 3 && authors.includes(actorId)) return 'Authors sit this vote out';
    if (play.faceoff.votes[actorId]) return 'Vote already locked';
    const picked = play.faceoff.answers?.find((answer) => answer.id === payload.targetId);
    if (!picked) return 'Unknown answer';
    if (play.faceoff.round >= 3) {
      const mine = secrets.faceoffAnswers?.[actorId]?.[play.faceoff.prompt ?? ''];
      if (mine && picked.text === mine) return 'You cannot vote for your own answer';
    }
    play.faceoff.votes[actorId] = payload.targetId;
    play.submittedIds = Object.keys(play.faceoff.votes);
    const voters = players.filter((player) => !authors.includes(player.id));
    if (play.submittedIds.length >= voters.length) finishFaceoffVote(players, play, secrets);
    return null;
  }
  if ((play.phase === 'faceoff-reveal' || play.phase === 'faceoff-round') && payload.kind === 'choice' && actorId === hostId) {
    advanceFaceoff(players, play, secrets, rng);
    return null;
  }
  return 'That move is not available now';
}

function openFaceoffReveal(play: PlayPublic, secrets: PartySecrets): void {
  if (!play.faceoff) return;
  play.faceoff.promptIndex = 0;
  showFaceoffPrompt(play, secrets);
}

function showFaceoffPrompt(play: PlayPublic, secrets: PartySecrets): void {
  if (!play.faceoff) return;
  const prompt = secrets.faceoffPrompts?.[play.faceoff.promptIndex] ?? '';
  const authors = secrets.faceoffAuthors?.[prompt] ?? [];
  play.faceoff.prompt = prompt;
  play.faceoff.votes = {};
  play.faceoff.answers = authors.map((authorId, index) => ({
    id: `ans_${index}`,
    text: secrets.faceoffAnswers?.[authorId]?.[prompt] ?? '…',
  }));
  play.phase = 'faceoff-reveal';
  play.step = `Round ${play.faceoff.round} of 3 · Answers`;
  play.instruction = prompt;
  play.timerEndsAt = undefined;
  play.submittedIds = [];
}

function finishFaceoffVote(players: Player[], play: PlayPublic, secrets: PartySecrets): void {
  if (!play.faceoff?.answers) return;
  const prompt = play.faceoff.prompt ?? '';
  const authors = secrets.faceoffAuthors?.[prompt] ?? [];
  const tally: Record<string, number> = {};
  for (const answer of play.faceoff.answers) tally[answer.id] = 0;
  for (const answerId of Object.values(play.faceoff.votes)) tally[answerId] = (tally[answerId] ?? 0) + 1;
  const voterCount = Math.max(1, players.length - authors.length);
  play.faceoff.answers = play.faceoff.answers.map((answer, index) => ({
    ...answer,
    authorId: authors[index],
    votes: tally[answer.id] ?? 0,
  }));
  const deltas: Record<string, number> = {};
  for (const player of players) deltas[player.id] = 0;
  for (const answer of play.faceoff.answers) {
    if (!answer.authorId) continue;
    const votes = answer.votes ?? 0;
    deltas[answer.authorId] = votes * 100 + (votes === voterCount && voterCount > 0 ? 500 : 0);
  }
  secrets.faceoffScores = secrets.faceoffScores ?? {};
  for (const [id, amount] of Object.entries(deltas)) secrets.faceoffScores[id] = (secrets.faceoffScores[id] ?? 0) + amount;
  play.scoreDeltas = deltas;
  play.phase = 'faceoff-round';
  play.step = `Round ${play.faceoff.round} of 3 · Reveal`;
  play.instruction = prompt;
}

function advanceFaceoff(players: Player[], play: PlayPublic, secrets: PartySecrets, rng: Rng): void {
  if (!play.faceoff) return;
  if (play.phase === 'faceoff-reveal') {
    play.phase = 'faceoff-vote';
    play.step = `Round ${play.faceoff.round} of 3 · Vote`;
    play.instruction = play.faceoff.prompt ?? '';
    play.timerEndsAt = Date.now() + 30000;
    return;
  }
  if (play.scoreDeltas) {
    play.scoreDeltas = undefined;
  }
  if (play.faceoff.promptIndex + 1 < play.faceoff.promptCount) {
    play.faceoff.promptIndex += 1;
    showFaceoffPrompt(play, secrets);
    return;
  }
  if (play.faceoff.round < 3) {
    const next = startFaceoffRound(players.map((player) => player.id), play.faceoff.round + 1, rng, secrets);
    Object.assign(play, next);
    return;
  }
  play.phase = 'faceoff-score';
  play.step = 'Scores';
  play.instruction = 'Funny Face-Off is over.';
  play.scoreDeltas = { ...(secrets.faceoffScores ?? {}) };
}

function applyHands(actorId: string, payload: PlayPayload, players: Player[], play: PlayPublic, secrets: PartySecrets): string | null {
  if (!play.hands) return 'No Hidden Hands round';
  if (!play.hands.alive.includes(actorId)) return 'You are out and watching';
  if (play.phase === 'hands-day' && payload.kind === 'choice' && actorId === players.find((player) => player.isHost)?.id) {
    play.phase = 'hands-vote';
    play.instruction = 'Vote to eliminate. A tie eliminates nobody.';
    play.timerEndsAt = Date.now() + 30000;
    play.submittedIds = [];
    play.hands.votes = {};
    return null;
  }
  if (play.phase === 'hands-night' && (payload.kind === 'hands' || payload.kind === 'dummy')) {
    if (play.hands.actedIds.includes(actorId)) return 'Already acted';
    if (payload.kind === 'hands') {
      if (!play.hands.alive.includes(payload.targetId) || payload.targetId === actorId) return 'Pick someone else';
      secrets.handsNight![actorId] = payload.targetId;
    }
    play.hands.actedIds.push(actorId);
    play.submittedIds = play.hands.actedIds;
    if (play.hands.alive.every((id) => play.hands!.actedIds.includes(id))) resolveHandsNight(players, play, secrets);
    return null;
  }
  if (play.phase === 'hands-vote' && payload.kind === 'vote') {
    if (payload.targetId === actorId) return 'You cannot vote for yourself';
    if (!play.hands.alive.includes(payload.targetId)) return 'Pick someone still in';
    if (play.hands.votes[actorId]) return 'Vote already locked';
    play.hands.votes[actorId] = payload.targetId;
    play.submittedIds = Object.keys(play.hands.votes);
    if (play.hands.alive.every((id) => play.hands!.votes[id])) resolveHandsVote(players, play, secrets);
    return null;
  }
  return 'That move is not available now';
}

function resolveHandsNight(players: Player[], play: PlayPublic, secrets: PartySecrets): void {
  if (!play.hands) return;
  const mafiaVotes: Record<string, string> = {};
  let doctorSave: string | undefined;
  let detective: string | undefined;
  for (const [id, target] of Object.entries(secrets.handsNight ?? {})) {
    const role = secrets.handsRoles?.[id];
    if (role === 'mafia') mafiaVotes[id] = target;
    if (role === 'doctor') doctorSave = target;
    if (role === 'detective') detective = target;
  }
  const target = majorityTarget(mafiaVotes) ?? Object.values(mafiaVotes)[0];
  if (target && target !== doctorSave) {
    play.hands.alive = play.hands.alive.filter((id) => id !== target);
    play.hands.out.push(target);
    const name = players.find((player) => player.id === target)?.name ?? 'Someone';
    play.hands.announcement = `${name} was taken out overnight.`;
  } else {
    play.hands.announcement = target && target === doctorSave ? 'Someone was attacked, but the doctor saved them.' : 'The night was quiet.';
  }
  if (detective && secrets.handsRoles?.[detective]) {
    secrets.handsNight = { detectiveResult: secrets.handsRoles[detective] === 'mafia' ? 'yes' : 'no', detectiveId: detective };
  } else {
    secrets.handsNight = {};
  }
  play.phase = 'hands-day';
  play.step = `Day ${play.hands.day}`;
  play.instruction = play.hands.announcement;
  play.timerEndsAt = Date.now() + 45000;
  play.submittedIds = [];
  checkHandsWin(players, play, secrets);
}

function resolveHandsVote(players: Player[], play: PlayPublic, secrets: PartySecrets): void {
  if (!play.hands) return;
  const target = majorityTarget(play.hands.votes);
  if (target) {
    play.hands.alive = play.hands.alive.filter((id) => id !== target);
    play.hands.out.push(target);
    play.hands.announcement = `${players.find((player) => player.id === target)?.name ?? 'Someone'} was voted out.`;
  } else {
    play.hands.announcement = 'The vote tied. Nobody was eliminated.';
  }
  checkHandsWin(players, play, secrets);
  if (play.hands.winner) return;
  play.hands.day += 1;
  play.hands.votes = {};
  play.hands.actedIds = [];
  secrets.handsNight = {};
  play.phase = 'hands-night';
  play.step = `Night ${play.hands.day}`;
  play.instruction = 'Hold to see your role, then tap. Everyone taps so nobody is singled out.';
  play.timerEndsAt = undefined;
  play.submittedIds = [];
}

function checkHandsWin(players: Player[], play: PlayPublic, secrets: PartySecrets): void {
  if (!play.hands) return;
  const winner = handsWinner(play.hands.alive, secrets.handsRoles ?? {});
  if (!winner) return;
  play.hands.winner = winner;
  play.phase = 'hands-score';
  play.step = 'Reveal';
  play.instruction = winner === 'mafia' ? 'The hidden team took over.' : 'The town found every hidden player.';
  play.timerEndsAt = undefined;
  play.scoreDeltas = Object.fromEntries(players.map((player) => [player.id, (secrets.handsRoles?.[player.id] === 'mafia') === (winner === 'mafia') ? 150 : 0]));
}

function applyCipher(actorId: string, payload: PlayPayload, players: Player[], play: PlayPublic, secrets: PartySecrets, family: boolean): string | null {
  const cipher = play.cipher;
  if (!cipher) return 'No cipher round';
  const team = cipher.teams[actorId];
  if (!team) return 'You are not on a team';
  if (play.phase === 'cipher-clue' && payload.kind === 'cipherClue') {
    if (cipher.captainIds[cipher.turn] !== actorId) return 'Only the captain gives the clue';
    const word = sanitizeText(payload.word.trim(), family).slice(0, 24);
    if (!word || word.includes(' ')) return 'One word only';
    if (cipher.words.some((item) => item.toLowerCase() === word.toLowerCase())) return 'Clue cannot be a grid word';
    cipher.clue = word;
    cipher.clueCount = Math.max(1, Math.min(9, Math.round(payload.count)));
    cipher.guessesLeft = cipher.clueCount + 1;
    play.phase = 'cipher-guess';
    play.instruction = `${cipher.turn === 'red' ? 'Red' : 'Blue'} team: ${word} · ${cipher.clueCount}`;
    cipher.log.push(play.instruction);
    return null;
  }
  if (play.phase === 'cipher-guess' && payload.kind === 'cipherPass') {
    if (team !== cipher.turn || cipher.captainIds[team] === actorId) return 'Only a guessing teammate can pass';
    endCipherTurn(play, `${team} passed.`);
    return null;
  }
  if (play.phase === 'cipher-guess' && payload.kind === 'cipherGuess') {
    if (team !== cipher.turn || cipher.captainIds[team] === actorId) return 'Only a guessing teammate can tap';
    if (cipher.revealed[payload.word]) return 'Already revealed';
    const color = secrets.cipherKey?.[payload.word];
    if (!color) return 'Unknown word';
    cipher.revealed[payload.word] = color;
    cipher.guessesLeft -= 1;
    if (color === 'assassin') {
      cipher.winner = cipher.turn === 'red' ? 'blue' : 'red';
      play.phase = 'cipher-score';
      play.instruction = 'The assassin word was tapped.';
      play.scoreDeltas = Object.fromEntries(players.map((player) => [player.id, cipher.teams[player.id] === cipher.winner ? 150 : 0]));
      return null;
    }
    const redLeft = cipher.words.filter((word) => secrets.cipherKey?.[word] === 'red' && !cipher.revealed[word]).length;
    const blueLeft = cipher.words.filter((word) => secrets.cipherKey?.[word] === 'blue' && !cipher.revealed[word]).length;
    if (redLeft === 0 || blueLeft === 0) {
      cipher.winner = redLeft === 0 ? 'red' : 'blue';
      play.phase = 'cipher-score';
      play.instruction = `${cipher.winner === 'red' ? 'Red' : 'Blue'} found every word.`;
      play.scoreDeltas = Object.fromEntries(players.map((player) => [player.id, cipher.teams[player.id] === cipher.winner ? 150 : 0]));
      return null;
    }
    if (color !== cipher.turn || cipher.guessesLeft <= 0) endCipherTurn(play, color !== cipher.turn ? 'Wrong color. Turn over.' : 'No guesses left.');
    return null;
  }
  return 'That move is not available now';
}

function endCipherTurn(play: PlayPublic, note: string): void {
  if (!play.cipher) return;
  play.cipher.log.push(note);
  play.cipher.turn = play.cipher.turn === 'red' ? 'blue' : 'red';
  play.cipher.clue = undefined;
  play.cipher.clueCount = undefined;
  play.cipher.guessesLeft = 0;
  play.phase = 'cipher-clue';
  play.instruction = `${play.cipher.turn === 'red' ? 'Red' : 'Blue'} captain gives a clue.`;
}

function applyOneClue(actorId: string, payload: PlayPayload, players: Player[], hostId: string, play: PlayPublic, secrets: PartySecrets, rng: Rng, family: boolean): string | null {
  const round = play.oneclue;
  if (!round) return 'No clue round';
  if (play.phase === 'oneclue-write' && payload.kind === 'text') {
    if (actorId === round.guesserId) return 'The guesser waits';
    if (play.submittedIds.includes(actorId)) return 'Already submitted';
    const text = sanitizeText(payload.text.trim(), family).split(/\s+/)[0] ?? '';
    if (!text) return 'Write one word';
    secrets.oneclueClues![actorId] = text;
    play.submittedIds.push(actorId);
    const writers = players.filter((player) => player.id !== round.guesserId);
    if (play.submittedIds.length >= writers.length) revealOneClues(play, secrets);
    return null;
  }
  if (play.phase === 'oneclue-review' && payload.kind === 'clueCancel' && actorId === hostId) {
    if (!round.cancelled.includes(payload.playerId)) round.cancelled.push(payload.playerId);
    return null;
  }
  if (play.phase === 'oneclue-review' && payload.kind === 'choice' && actorId === hostId) {
    play.phase = 'oneclue-guess';
    play.instruction = 'Guesser sees the clues that survived and gets one guess.';
    play.timerEndsAt = Date.now() + 30000;
    round.clues = Object.fromEntries(Object.entries(secrets.oneclueClues ?? {}).filter(([id]) => !round.cancelled.includes(id)));
    return null;
  }
  if (play.phase === 'oneclue-guess' && payload.kind === 'text') {
    if (actorId !== round.guesserId) return 'Only the guesser answers';
    round.guess = sanitizeText(payload.text.trim(), family).slice(0, 40);
    round.correct = stemClue(round.guess) === stemClue(secrets.oneclueWord ?? '');
    if (round.correct) round.teamScore += 1;
    round.word = secrets.oneclueWord;
    play.phase = 'oneclue-reveal';
    play.instruction = round.correct ? 'Correct!' : `The word was ${secrets.oneclueWord}.`;
    play.timerEndsAt = undefined;
    return null;
  }
  if (play.phase === 'oneclue-reveal' && payload.kind === 'choice' && actorId === hostId) {
    if (round.round >= round.maxRounds) {
      play.phase = 'oneclue-score';
      play.instruction = `Team score: ${round.teamScore} of 13.`;
      play.scoreDeltas = Object.fromEntries(players.map((player) => [player.id, round.teamScore * 20]));
      return null;
    }
    const next = startOneClue(players.map((player) => player.id), round.round + 1, round.teamScore, rng, secrets);
    Object.assign(play, next);
    return null;
  }
  return 'That move is not available now';
}

function revealOneClues(play: PlayPublic, secrets: PartySecrets): void {
  if (!play.oneclue) return;
  play.oneclue.cancelled = cancelledClueIds(secrets.oneclueClues ?? {});
  play.oneclue.clues = { ...(secrets.oneclueClues ?? {}) };
  play.phase = 'oneclue-review';
  play.instruction = 'Matching clues are cancelled. The host can cancel more, then reveal.';
  play.timerEndsAt = undefined;
}

export function tickParty(now: number, players: Player[], play: PlayPublic, secrets: PartySecrets, _rng: Rng): boolean {
  if (!play.timerEndsAt || now < play.timerEndsAt) return false;
  if (play.game === 'forehead' && play.phase === 'forehead-play') {
    nextForehead(players, play, secrets);
    return true;
  }
  if (play.game === 'faceoff' && play.phase === 'faceoff-write') {
    for (const player of players) {
      if (play.submittedIds.includes(player.id)) continue;
      const prompts = privateParty('faceoff', player.id, play, secrets)?.faceoff?.prompts ?? [];
      secrets.faceoffAnswers![player.id] = Object.fromEntries(prompts.map((prompt) => [prompt, 'no answer']));
      play.submittedIds.push(player.id);
    }
    openFaceoffReveal(play, secrets);
    return true;
  }
  if (play.game === 'faceoff' && play.phase === 'faceoff-vote') {
    finishFaceoffVote(players, play, secrets);
    return true;
  }
  if (play.game === 'hands' && play.phase === 'hands-day') {
    play.phase = 'hands-vote';
    play.instruction = 'Vote to eliminate. A tie eliminates nobody.';
    play.timerEndsAt = Date.now() + 30000;
    play.submittedIds = [];
    if (play.hands) play.hands.votes = {};
    return true;
  }
  if (play.game === 'hands' && play.phase === 'hands-vote') {
    resolveHandsVote(players, play, secrets);
    return true;
  }
  if (play.game === 'oneclue' && play.phase === 'oneclue-write') {
    for (const player of players) {
      if (player.id === play.oneclue?.guesserId || play.submittedIds.includes(player.id)) continue;
      secrets.oneclueClues![player.id] = 'clue';
      play.submittedIds.push(player.id);
    }
    revealOneClues(play, secrets);
    return true;
  }
  if (play.game === 'oneclue' && play.phase === 'oneclue-guess' && play.oneclue) {
    play.oneclue.guess = '';
    play.oneclue.correct = false;
    play.oneclue.word = secrets.oneclueWord;
    play.phase = 'oneclue-reveal';
    play.instruction = `Time. The word was ${secrets.oneclueWord}.`;
    play.timerEndsAt = undefined;
    return true;
  }
  return false;
}

export function continueParty(actorId: string, hostId: string, players: Player[], play: PlayPublic, secrets: PartySecrets, rng: Rng): boolean {
  if (actorId !== hostId) return false;
  if (play.game === 'faceoff' && (play.phase === 'faceoff-reveal' || play.phase === 'faceoff-round')) {
    advanceFaceoff(players, play, secrets, rng);
    return true;
  }
  if (play.game === 'hands' && play.phase === 'hands-day') {
    play.phase = 'hands-vote';
    play.instruction = 'Vote to eliminate. A tie eliminates nobody.';
    play.timerEndsAt = Date.now() + 30000;
    play.submittedIds = [];
    if (play.hands) play.hands.votes = {};
    return true;
  }
  if (play.game === 'oneclue' && (play.phase === 'oneclue-review' || play.phase === 'oneclue-reveal')) {
    applyOneClue(hostId, { kind: 'choice', value: 'next' }, players, hostId, play, secrets, rng, false);
    return true;
  }
  return false;
}

export function botParty(bot: Player, players: Player[], play: PlayPublic, secrets: PartySecrets, rng: Rng, family: boolean): boolean {
  const hostId = players.find((player) => player.isHost)?.id ?? players[0]!.id;
  if (play.game === 'forehead' && play.phase === 'forehead-play' && play.forehead?.guesserId === bot.id) {
    applyForehead(bot.id, { kind: 'forehead', action: rng() < 0.7 ? 'got' : 'pass' }, players, play, secrets);
    return true;
  }
  if (play.game === 'faceoff' && play.phase === 'faceoff-write' && !play.submittedIds.includes(bot.id)) {
    const prompts = privateParty('faceoff', bot.id, play, secrets)?.faceoff?.prompts ?? [];
    applyFaceoff(bot.id, { kind: 'faceoff', answers: Object.fromEntries(prompts.map((prompt) => [prompt, `${bot.name} says maybe`])) }, players, hostId, play, secrets, rng, family);
    return true;
  }
  if (play.game === 'faceoff' && play.phase === 'faceoff-vote' && !play.faceoff?.votes[bot.id]) {
    const authors = secrets.faceoffAuthors?.[play.faceoff?.prompt ?? ''] ?? [];
    if (authors.includes(bot.id)) return false;
    const answer = play.faceoff?.answers?.[Math.floor(rng() * (play.faceoff.answers.length || 1))];
    if (answer) applyFaceoff(bot.id, { kind: 'vote', targetId: answer.id }, players, hostId, play, secrets, rng, family);
    return true;
  }
  if (play.game === 'hands' && play.phase === 'hands-night' && play.hands?.alive.includes(bot.id) && !play.hands.actedIds.includes(bot.id)) {
    const role = secrets.handsRoles?.[bot.id];
    const targets = play.hands.alive.filter((id) => id !== bot.id);
    if (role === 'villager' || targets.length === 0) applyHands(bot.id, { kind: 'dummy' }, players, play, secrets);
    else applyHands(bot.id, { kind: 'hands', targetId: pickOne(targets, rng) }, players, play, secrets);
    return true;
  }
  if (play.game === 'hands' && play.phase === 'hands-vote' && play.hands?.alive.includes(bot.id) && !play.hands.votes[bot.id]) {
    const targets = play.hands.alive.filter((id) => id !== bot.id);
    if (targets[0]) applyHands(bot.id, { kind: 'vote', targetId: pickOne(targets, rng) }, players, play, secrets);
    return true;
  }
  if (play.game === 'cipher' && play.cipher) {
    const team = play.cipher.teams[bot.id];
    if (play.phase === 'cipher-clue' && team && play.cipher.captainIds[team] === bot.id && play.cipher.turn === team) {
      applyCipher(bot.id, { kind: 'cipherClue', word: 'group', count: 2 }, players, play, secrets, family);
      return true;
    }
    if (play.phase === 'cipher-guess' && team === play.cipher.turn && play.cipher.captainIds[team] !== bot.id) {
      const open = play.cipher.words.find((word) => !play.cipher!.revealed[word] && secrets.cipherKey?.[word] === team);
      if (open) applyCipher(bot.id, { kind: 'cipherGuess', word: open }, players, play, secrets, family);
      else applyCipher(bot.id, { kind: 'cipherPass' }, players, play, secrets, family);
      return true;
    }
  }
  if (play.game === 'oneclue' && play.oneclue) {
    if (play.phase === 'oneclue-write' && bot.id !== play.oneclue.guesserId && !play.submittedIds.includes(bot.id)) {
      applyOneClue(bot.id, { kind: 'text', text: `${bot.name.slice(0, 4)}${Math.floor(rng() * 9)}` }, players, hostId, play, secrets, rng, family);
      return true;
    }
    if (play.phase === 'oneclue-guess' && bot.id === play.oneclue.guesserId) {
      applyOneClue(bot.id, { kind: 'text', text: secrets.oneclueWord ?? 'guess' }, players, hostId, play, secrets, rng, family);
      return true;
    }
  }
  return false;
}
