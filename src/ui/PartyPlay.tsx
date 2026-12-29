import { useState } from 'react';
import type { PlayPayload, PrivateView, PublicRoom } from '../types';
import { VotePick, waitingNames } from './VotePick';

export function PartyPlay({
  room,
  you,
  youId,
  isHost,
  hold,
  setHold,
  act,
}: {
  room: PublicRoom;
  you: PrivateView | null;
  youId: string;
  isHost: boolean;
  hold: boolean;
  setHold: (value: boolean) => void;
  act: (payload: PlayPayload) => void;
}) {
  const play = room.play!;
  const nameOf = (id?: string) => room.players.find((player) => player.id === id)?.name ?? 'Someone';
  const [draft, setDraft] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [clue, setClue] = useState('');
  const [count, setCount] = useState(2);
  const [pick, setPick] = useState<string | null>(null);

  if (play.game === 'forehead' && play.forehead) {
    const guesser = play.forehead.guesserId === youId;
    return (
      <div className={`stack ${guesser ? 'forehead-stage' : ''}`} data-testid="forehead-play">
        <p className="kicker">{nameOf(play.forehead.guesserId)} is guessing · {play.forehead.deck}</p>
        <div className="forehead-word" data-testid="forehead-word">{play.forehead.word}</div>
        <p>Got it {play.forehead.got} · Pass {play.forehead.passed}</p>
        {guesser ? (
          <div className="forehead-taps">
            <button className="btn secondary" data-testid="forehead-pass" onClick={() => act({ kind: 'forehead', action: 'pass' })}>Pass</button>
            <button className="btn" data-testid="forehead-got" onClick={() => act({ kind: 'forehead', action: 'got' })}>Got it</button>
          </div>
        ) : (
          <p className="muted">Shout clues. Do not say the word.</p>
        )}
      </div>
    );
  }

  if (play.game === 'faceoff' && play.faceoff) {
    const prompts = you?.play?.faceoff?.prompts ?? [];
    const canVote = play.phase === 'faceoff-vote' && (play.faceoff.round >= 3 || !(you?.play?.faceoff?.prompts ?? []).includes(play.faceoff.prompt ?? ''));
    return (
      <div className="stack" data-testid="faceoff-play">
        <p className="kicker">{play.step}</p>
        {play.faceoff.prompt ? <h3 data-testid="faceoff-prompt">{play.faceoff.prompt}</h3> : null}
        {play.phase === 'faceoff-write' ? (
          <>
            {prompts.map((prompt) => (
              <label key={prompt} className="stack">
                <span>{prompt}</span>
                <input className="field" data-testid="faceoff-answer" value={answers[prompt] ?? ''} onChange={(event) => setAnswers({ ...answers, [prompt]: event.target.value })} />
              </label>
            ))}
            <button className="btn" data-testid="faceoff-submit" disabled={play.submittedIds.includes(youId)} onClick={() => act({ kind: 'faceoff', answers })}>Submit answers</button>
          </>
        ) : null}
        {(play.phase === 'faceoff-reveal' || play.phase === 'faceoff-vote' || play.phase === 'faceoff-round') && play.faceoff.answers ? (
          play.phase === 'faceoff-vote' ? (
            canVote ? (
              <VotePick
                locked={Boolean(play.faceoff.votes[youId])}
                waitingOn={waitingNames(room.players, Object.keys(play.faceoff.votes), youId)}
                onSubmit={(targetId) => act({ kind: 'vote', targetId })}
                options={play.faceoff.answers.map((answer) => ({ id: answer.id, label: answer.text, testId: 'faceoff-vote' }))}
              />
            ) : (
              <p className="muted">You wrote one of these. Sit this vote out.</p>
            )
          ) : (
            play.faceoff.answers.map((answer) => (
              <div key={answer.id} className="score-row">
                <span>{answer.text}{answer.authorId ? ` · ${nameOf(answer.authorId)}` : ''}</span>
                <strong>{answer.votes ?? ''}</strong>
              </div>
            ))
          )
        ) : null}
        {isHost && (play.phase === 'faceoff-reveal' || play.phase === 'faceoff-round') ? (
          <button className="btn" data-testid="continue" onClick={() => act({ kind: 'choice', value: 'next' })}>Next</button>
        ) : null}
      </div>
    );
  }

  if (play.game === 'hands' && play.hands) {
    const role = you?.play?.hands?.role;
    const out = !play.hands.alive.includes(youId);
    return (
      <div className="stack" data-testid="hands-play">
        {out ? <p data-testid="hands-out">You’re out. You can still watch.</p> : null}
        {play.phase === 'hands-night' && !out ? (
          <>
            <button
              className="hold-card"
              data-testid="hands-hold"
              onPointerDown={() => setHold(true)}
              onPointerUp={() => setHold(false)}
              onPointerLeave={() => setHold(false)}
            >
              {hold ? <strong>{role}</strong> : 'Hold to see your role'}
            </button>
            {play.hands.actedIds.includes(youId) ? <p className="muted">Locked in. Waiting…</p> : (
              <>
                <p>Tap someone. Everyone taps, whatever the role.</p>
                {play.hands.alive.filter((id) => id !== youId).map((id) => (
                  <button key={id} className="vote-btn" data-testid="hands-target" onClick={() => act({ kind: 'hands', targetId: id })}>{nameOf(id)}</button>
                ))}
                <button className="btn secondary" data-testid="hands-watch" onClick={() => act({ kind: 'dummy' })}>Keep watch</button>
              </>
            )}
          </>
        ) : null}
        {play.phase === 'hands-day' ? (
          <>
            <p data-testid="hands-announce">{play.hands.announcement}</p>
            {isHost ? <button className="btn" data-testid="continue" onClick={() => act({ kind: 'choice', value: 'vote' })}>Start the vote</button> : <p className="muted">Waiting for the host…</p>}
          </>
        ) : null}
        {play.phase === 'hands-vote' && !out ? (
          <VotePick
            locked={Boolean(play.hands.votes[youId])}
            waitingOn={waitingNames(room.players.filter((player) => play.hands!.alive.includes(player.id)), Object.keys(play.hands.votes), youId)}
            onSubmit={(targetId) => act({ kind: 'vote', targetId })}
            options={play.hands.alive.map((id) => ({ id, label: nameOf(id), disabled: id === youId, note: id === youId ? '(you)' : undefined, testId: 'vote-player' }))}
          />
        ) : null}
        {play.phase === 'hands-score' ? <p>{play.instruction}</p> : null}
      </div>
    );
  }

  if (play.game === 'cipher' && play.cipher) {
    const mine = you?.play?.cipher;
    return (
      <div className="stack" data-testid="cipher-play">
        <p className="kicker">{mine?.team === 'red' ? 'Red team' : 'Blue team'}{mine?.captain ? ' · captain' : ''}</p>
        {mine?.captain ? (
          <button className="hold-card" data-testid="cipher-hold" onPointerDown={() => setHold(true)} onPointerUp={() => setHold(false)} onPointerLeave={() => setHold(false)}>
            {hold ? 'Key visible' : 'Hold to see the key'}
          </button>
        ) : null}
        {play.cipher.clue ? <p data-testid="cipher-clue">{play.cipher.clue} · {play.cipher.clueCount}</p> : null}
        <div className="cipher-grid">
          {play.cipher.words.map((word) => {
            const shown = play.cipher!.revealed[word] ?? (hold && mine?.key ? mine.key[word] : undefined);
            return (
              <button
                key={word}
                className={`cipher-cell ${shown ?? ''} ${pick === word ? 'selected' : ''}`}
                data-testid="cipher-word"
                disabled={Boolean(play.cipher!.revealed[word]) || play.phase !== 'cipher-guess' || mine?.captain || mine?.team !== play.cipher!.turn}
                onClick={() => setPick(word)}
              >
                {word}
              </button>
            );
          })}
        </div>
        {play.phase === 'cipher-clue' && mine?.captain && mine.team === play.cipher.turn ? (
          <>
            <input className="field" data-testid="cipher-clue-input" value={clue} onChange={(event) => setClue(event.target.value)} placeholder="One-word clue" />
            <input className="field" data-testid="cipher-count" inputMode="numeric" value={count} onChange={(event) => setCount(Number(event.target.value))} />
            <button className="btn" data-testid="cipher-clue-submit" onClick={() => act({ kind: 'cipherClue', word: clue, count })}>Send clue</button>
          </>
        ) : null}
        {play.phase === 'cipher-guess' && pick ? (
          <button className="btn" data-testid="cipher-confirm" onClick={() => { act({ kind: 'cipherGuess', word: pick }); setPick(null); }}>Confirm {pick}</button>
        ) : null}
        {play.phase === 'cipher-guess' && !mine?.captain && mine?.team === play.cipher.turn ? (
          <button className="btn secondary" data-testid="cipher-pass" onClick={() => act({ kind: 'cipherPass' })}>Pass</button>
        ) : null}
      </div>
    );
  }

  if (play.game === 'oneclue' && play.oneclue) {
    const guesser = play.oneclue.guesserId === youId;
    return (
      <div className="stack" data-testid="oneclue-play">
        <p className="kicker">Card {play.oneclue.round} of 13 · {nameOf(play.oneclue.guesserId)} guesses · team {play.oneclue.teamScore}</p>
        {!guesser && you?.play?.oneclue?.word ? <h3 data-testid="oneclue-word">{you.play.oneclue.word}</h3> : null}
        {play.phase === 'oneclue-write' && !guesser ? (
          <>
            <input className="field" data-testid="oneclue-input" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="One word" />
            <button className="btn" data-testid="oneclue-submit" disabled={play.submittedIds.includes(youId)} onClick={() => act({ kind: 'text', text: draft })}>Submit clue</button>
          </>
        ) : null}
        {play.phase === 'oneclue-write' && guesser ? <p>Wait for the clues.</p> : null}
        {(play.phase === 'oneclue-review' || play.phase === 'oneclue-guess' || play.phase === 'oneclue-reveal') ? (
          Object.entries(play.oneclue.clues).map(([id, text]) => (
            <button key={id} className={`vote-btn ${play.oneclue!.cancelled.includes(id) ? 'own' : ''}`} data-testid="oneclue-clue" disabled={!isHost || play.phase !== 'oneclue-review'} onClick={() => act({ kind: 'clueCancel', playerId: id })}>
              {text}{play.oneclue!.cancelled.includes(id) ? ' · cancelled' : ''}
            </button>
          ))
        ) : null}
        {play.phase === 'oneclue-guess' && guesser ? (
          <>
            <input className="field" data-testid="oneclue-guess" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Your guess" />
            <button className="btn" data-testid="oneclue-guess-submit" onClick={() => act({ kind: 'text', text: draft })}>Submit guess</button>
          </>
        ) : null}
        {play.phase === 'oneclue-reveal' ? <p data-testid="oneclue-reveal">{play.instruction}</p> : null}
        {isHost && (play.phase === 'oneclue-review' || play.phase === 'oneclue-reveal') ? (
          <button className="btn" data-testid="continue" onClick={() => act({ kind: 'choice', value: 'next' })}>Next</button>
        ) : null}
      </div>
    );
  }

  return null;
}
