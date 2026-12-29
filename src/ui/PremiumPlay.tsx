import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EMOJI_CATEGORIES, searchEmojis } from '../games/emojiCatalog';
import { BLITZ_ALLITERATION_POINTS, RANK_POSITION_POINTS, SKETCH_LOGICAL_HEIGHT, SKETCH_LOGICAL_WIDTH, blitzAlliteration, rankGuesstimates, rankMarks, scoreRank, simplifyStrokes } from '../games/premiumLogic';
import { session } from '../session';
import type { PlayPayload, PrivateView, PublicRoom, Stroke } from '../types';
import { DIAL_TARGET_COLOR, DialFace, dialPlayerColor } from './DialFace';
import { VotePick, waitingNames } from './VotePick';
import { PartyPlay } from './PartyPlay';
import { isPartyGame } from '../room/partyGames';

export function PremiumPlay({
  room,
  you,
  youId,
  isHost,
  hold,
  setHold,
  seenCard,
  setSeenCard,
}: {
  room: PublicRoom;
  you: PrivateView | null;
  youId: string;
  isHost: boolean;
  hold: boolean;
  setHold: (value: boolean) => void;
  seenCard: boolean;
  setSeenCard: (value: boolean) => void;
}) {
  const play = room.play;
  const [draft, setDraft] = useState('');
  const [num, setNum] = useState('');
  const [dial, setDial] = useState(50);
  const [truths, setTruths] = useState(['', '', '']);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [emojis, setEmojis] = useState<string[]>([]);
  const [emojiCat, setEmojiCat] = useState(EMOJI_CATEGORIES[0]!.id);
  const [emojiQuery, setEmojiQuery] = useState('');
  const [order, setOrder] = useState<string[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [spyCrossed, setSpyCrossed] = useState<string[]>([]);
  const [spyGuessing, setSpyGuessing] = useState(false);
  const [spyAccusing, setSpyAccusing] = useState(false);

  useEffect(() => {
    setDraft('');
    setNum('');
    setEmojis([]);
    setEmojiQuery('');
    setStrokes([]);
    setTruths(['', '', '']);
    setAnswers({});
    setOrder(play?.rank?.items ?? []);
    setSpyGuessing(false);
    setSpyAccusing(false);
  }, [play?.phase, play?.sketch?.turn, play?.truths?.index]);

  useEffect(() => {
    setSpyCrossed([]);
  }, [room.round, play?.game]);

  const blitzHydrated = useRef(false);
  useEffect(() => {
    if (play?.phase !== 'blitz-write') {
      blitzHydrated.current = false;
      return;
    }
    if (blitzHydrated.current) return;
    const saved = you?.play?.blitz?.answers;
    if (!saved) return;
    setAnswers(saved);
    blitzHydrated.current = true;
  }, [play?.phase, you?.play?.blitz?.answers]);

  useEffect(() => {
    if (play?.phase !== 'blitz-write' || play.submittedIds.includes(youId) || !blitzHydrated.current) return;
    const timer = window.setTimeout(() => {
      session.act({ type: 'play', payload: { kind: 'answers', answers } });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [answers, play?.phase, play?.submittedIds, youId]);

  if (!play) return null;
  const submitted = play.submittedIds.includes(youId);
  const act = (payload: PlayPayload) => session.act({ type: 'play', payload });
  const nameOf = (id?: string) => room.players.find((player) => player.id === id)?.name ?? 'Someone';

  return (
    <section className={`card stack ${play.phase === 'sketch-draw' ? 'sketch-draw' : ''}`} data-testid={`game-${play.game}`}>
      {play.phase === 'sketch-draw' ? null : <h2>{titleFor(play.phase)}</h2>}
      {play.phase === 'sketch-draw' ? null : <div className="banner">{play.instruction}</div>}
      {play.timerEndsAt ? <Timer endsAt={play.timerEndsAt} /> : null}

      {play.game === 'spy' && play.spy ? (
        <SpyHunt
          room={room}
          you={you}
          youId={youId}
          isHost={isHost}
          hold={hold}
          setHold={setHold}
          setSeenCard={setSeenCard}
          act={act}
          nameOf={nameOf}
          crossed={spyCrossed}
          setCrossed={setSpyCrossed}
          guessing={spyGuessing}
          setGuessing={setSpyGuessing}
          accusing={spyAccusing}
          setAccusing={setSpyAccusing}
        />
      ) : null}

      {play.game === 'sketch' && play.sketch ? (
        <SketchChain
          room={room}
          you={you}
          isHost={isHost}
          submitted={submitted}
          strokes={strokes}
          setStrokes={setStrokes}
          draft={draft}
          setDraft={setDraft}
          act={act}
          nameOf={nameOf}
        />
      ) : null}

      {isPartyGame(play.game) ? (
        <PartyPlay room={room} you={you} youId={youId} isHost={isHost} hold={hold} setHold={setHold} act={act} />
      ) : null}

      {play.game === 'dial' && play.dial ? (
        <>
          {play.phase === 'dial-clue' && play.dial.clueGiverId === youId ? (
            <>
              <p className="small">You see the target. Type a clue that points to that spot.</p>
              <DialFace left={play.dial.left} right={play.dial.right} value={you?.play?.dial?.target ?? 50} />
              <input className="field" data-testid="dial-clue" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Your clue" />
              <button className="btn" onClick={() => act({ kind: 'text', text: draft })}>
                Send clue
              </button>
            </>
          ) : null}
          {play.phase === 'dial-clue' && play.dial.clueGiverId !== youId ? (
            <>
              <p className="small">Wait for the clue. The needle stays hidden until then.</p>
              <DialFace left={play.dial.left} right={play.dial.right} value={50} />
              <p>Waiting for {nameOf(play.dial.clueGiverId)}…</p>
            </>
          ) : null}
          {play.phase === 'dial-guess' ? (
            <>
              <p>Clue: {play.dial.clue}</p>
              {play.dial.clueGiverId !== youId ? (
                <>
                  <p className="small">Drag the needle to your guess, then lock it.</p>
                  <DialFace left={play.dial.left} right={play.dial.right} value={dial} interactive={!submitted} onChange={setDial} />
                  <input className="dial" data-testid="dial-slider" type="range" min={0} max={100} value={dial} onChange={(event) => setDial(Number(event.target.value))} />
                  <button className="btn" disabled={submitted} onClick={() => act({ kind: 'dial', value: dial })}>
                    Lock guess
                  </button>
                </>
              ) : (
                <>
                  <p className="small">Watch the guesses come in. Your clue is locked.</p>
                  <DialFace left={play.dial.left} right={play.dial.right} value={you?.play?.dial?.target ?? 50} />
                  <p>Waiting for guesses…</p>
                </>
              )}
            </>
          ) : null}
          {play.phase === 'dial-reveal' ? (
            <DialReveal
              left={play.dial.left}
              right={play.dial.right}
              target={play.dial.target ?? 50}
              guesses={play.dial.guesses}
              deltas={play.scoreDeltas}
              players={room.players}
            />
          ) : null}
        </>
      ) : null}

      {play.game === 'herd' && play.herd ? (
        <>
          <h3>{play.herd.prompt}</h3>
          {play.phase === 'herd-write' ? (
            <>
              <input className="field" data-testid="herd-input" value={draft} onChange={(event) => setDraft(event.target.value)} />
              <button className="btn" disabled={submitted} onClick={() => act({ kind: 'text', text: draft })}>
                Submit answer
              </button>
            </>
          ) : (
            <div data-testid="premium-reveal">
              {Object.entries(play.herd.answers).map(([id, text]) => (
                <p key={id}>
                  {nameOf(id)}: {text}
                </p>
              ))}
            </div>
          )}
        </>
      ) : null}

      {play.game === 'guess' && play.guess ? (
        <>
          <h3>{play.guess.question}</h3>
          <p className="small muted">{play.guess.rule}</p>
          {play.phase === 'guess-write' ? (
            <>
              <input className="field" data-testid="guess-input" inputMode="numeric" value={num} onChange={(event) => setNum(event.target.value)} />
              <button className="btn" disabled={submitted} onClick={() => act({ kind: 'number', value: Number(num) })}>
                Submit guess
              </button>
            </>
          ) : null}
          {play.phase === 'guess-bet' ? (
            <VotePick
              locked={submitted}
              waitingOn={waitingNames(room.players, play.submittedIds, youId)}
              submitLabel="Submit bet"
              onSubmit={(targetId) => act({ kind: 'vote', targetId })}
              options={room.players.map((player) => ({
                id: player.id,
                label: `${player.name}: ${play.guess!.guesses[player.id]}`,
                testId: 'vote-player',
              }))}
            />
          ) : null}
          {play.phase === 'guess-reveal' ? (
            <div className="stack" data-testid="premium-reveal">
              <div className="rank-card real" data-testid="guess-answer">
                <div className="kicker">Real answer</div>
                <h3>{play.guess.answer}</h3>
                <p className="small muted">{play.guess.note}</p>
              </div>
              {rankGuesstimates(play.guess.answer ?? 0, play.guess.guesses).map((row, index) => {
                const player = room.players.find((item) => item.id === row.id);
                return (
                  <div key={row.id} className="score-row" data-testid="guess-rank-row">
                    <span>
                      {index + 1}. {player?.avatar} {player?.name ?? 'Player'}
                      <div className="small muted">
                        Guessed {row.guess} · {row.off} away
                      </div>
                    </span>
                    <strong>+{play.scoreDeltas?.[row.id] ?? 0}</strong>
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}

      {play.game === 'truths' && play.truths ? (
        <>
          {play.phase === 'truths-write' ? (
            <>
              <input className="field" data-testid="truth-1" placeholder="Truth 1" value={truths[0]} onChange={(event) => setTruths([event.target.value, truths[1]!, truths[2]!])} />
              <input className="field" placeholder="Truth 2" value={truths[1]} onChange={(event) => setTruths([truths[0]!, event.target.value, truths[2]!])} />
              <input className="field" placeholder="Lie" value={truths[2]} onChange={(event) => setTruths([truths[0]!, truths[1]!, event.target.value])} />
              <button
                className="btn"
                data-testid="truth-submit"
                disabled={submitted}
                onClick={() => act({ kind: 'truths', truths: [truths[0]!, truths[1]!], lie: truths[2]! })}
              >
                Lock my three
              </button>
            </>
          ) : null}
          {play.phase === 'truths-vote' || play.phase === 'truths-reveal' ? (
            <>
              <p>{nameOf(play.truths.ownerId)} says:</p>
              {play.phase === 'truths-vote' && play.truths.ownerId !== youId ? (
                <VotePick
                  locked={play.truths.votes[youId] !== undefined}
                  waitingOn={waitingNames(
                    room.players.filter((player) => player.id !== play.truths!.ownerId),
                    Object.keys(play.truths.votes),
                    youId,
                  )}
                  onSubmit={(id) => act({ kind: 'truthVote', index: Number(id) })}
                  options={(play.truths.cards ?? []).map((card, index) => ({
                    id: String(index),
                    label: card,
                    testId: 'truth-card',
                  }))}
                />
              ) : (
                (play.truths.cards ?? []).map((card, index) => (
                  <div key={card} className="vote-btn" data-testid="truth-card">
                    {card} {play.phase === 'truths-reveal' && play.truths!.lieIndex === index ? '· LIE' : ''}
                  </div>
                ))
              )}
            </>
          ) : null}
        </>
      ) : null}

      {play.game === 'blitz' && play.blitz ? (
        <>
          <h3>Letter {play.blitz.letter}</h3>
          {play.phase === 'blitz-write'
            ? play.blitz.categories.map((category) => (
                <input
                  key={category}
                  className="field"
                  data-testid="blitz-input"
                  placeholder={category}
                  disabled={submitted}
                  value={answers[category] ?? ''}
                  onChange={(event) => setAnswers({ ...answers, [category]: event.target.value })}
                  onBlur={() => act({ kind: 'answers', answers })}
                />
              ))
            : null}
          {play.phase === 'blitz-write' ? (
            <>
              <p className="small muted">Answers save as you type. I’m done is optional.</p>
              <button className="btn" data-testid="blitz-submit" disabled={submitted} onClick={() => act({ kind: 'answers', answers, done: true })}>
                I’m done
              </button>
            </>
          ) : null}
          {play.phase === 'blitz-review' || play.phase === 'blitz-reveal' ? (
            <div className="stack" data-testid="premium-reveal">
              <p className="small">{isHost && play.phase === 'blitz-review' ? 'Host: tap an answer to throw it out' : 'Struck answers score 0.'}</p>
              {room.players.map((player) => (
                <div key={player.id} className="rank-card" data-testid="blitz-player-card">
                  <div className="spread">
                    <strong>{player.name}</strong>
                    <span className="badge">+{play.scoreDeltas?.[player.id] ?? 0}</span>
                  </div>
                  {play.blitz!.categories.map((category) => {
                    const answer = play.blitz!.answers[player.id]?.[category] || '';
                    const thrown = (play.blitz!.vetoes[player.id] ?? []).includes(category);
                    const bonus = !thrown && blitzAlliteration(answer, play.blitz!.letter);
                    return (
                      <button
                        key={category}
                        className={`vote-btn ${thrown ? 'blitz-out' : ''}`}
                        data-testid="blitz-answer"
                        disabled={!isHost || play.phase !== 'blitz-review'}
                        onClick={() => act({ kind: 'veto', playerId: player.id, category })}
                      >
                        <span>
                          {category}: <span className={thrown ? 'struck' : ''}>{answer || '—'}</span>
                        </span>
                        {bonus ? <span className="badge" data-testid="blitz-bonus">alliteration bonus · {BLITZ_ALLITERATION_POINTS}</span> : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : null}
          {isHost && play.phase === 'blitz-write' ? (
            <button className="btn secondary" data-testid="skip-timer" onClick={() => act({ kind: 'skipTimer' })}>
              Time’s up
            </button>
          ) : null}
        </>
      ) : null}

      {play.game === 'emoji' && play.emoji ? (
        <>
          <p className="small muted">{play.emoji.category}</p>
          {play.phase === 'emoji-clue' && play.emoji.clueGiverId === youId ? (
            <EmojiPicker
              title={you?.play?.emoji?.title ?? 'Secret title'}
              emojis={emojis}
              setEmojis={setEmojis}
              category={emojiCat}
              setCategory={setEmojiCat}
              query={emojiQuery}
              setQuery={setEmojiQuery}
              onSend={() => act({ kind: 'emoji', emojis })}
            />
          ) : null}
          {play.phase === 'emoji-guess' ? (
            <>
              <h3>{play.emoji.emojis.join(' ')}</h3>
              {play.emoji.clueGiverId !== youId ? (
                <>
                  <input className="field" data-testid="emoji-guess" value={draft} onChange={(event) => setDraft(event.target.value)} />
                  <button className="btn" disabled={submitted} onClick={() => act({ kind: 'text', text: draft })}>
                    Guess
                  </button>
                </>
              ) : (
                <p>Waiting for guesses…</p>
              )}
            </>
          ) : null}
          {play.phase === 'emoji-reveal' ? <p data-testid="premium-reveal">Title: {play.emoji.title}</p> : null}
        </>
      ) : null}

      {play.game === 'rank' && play.rank ? (
        <>
          {play.phase !== 'rank-reveal' ? <h3>{play.rank.criterion}</h3> : null}
          {(play.phase === 'rank-set' && play.rank.rankerId === youId) || (play.phase === 'rank-guess' && play.rank.rankerId !== youId) ? (
            <RankList order={order.length ? order : play.rank.items} setOrder={setOrder} />
          ) : play.phase !== 'rank-reveal' ? (
            <p>Waiting…</p>
          ) : null}
          {(play.phase === 'rank-set' && play.rank.rankerId === youId) || (play.phase === 'rank-guess' && play.rank.rankerId !== youId) ? (
            <button className="btn" data-testid="rank-submit" onClick={() => act({ kind: 'rank', order: order.length ? order : play.rank!.items })}>
              Lock ranking
            </button>
          ) : null}
          {play.phase === 'rank-reveal' ? (
            <RankReveal
              room={room}
              rankerId={play.rank.rankerId}
              criterion={play.rank.criterion}
              secret={play.rank.secret ?? []}
              guesses={play.rank.guesses}
              deltas={play.scoreDeltas ?? {}}
            />
          ) : null}
        </>
      ) : null}

      {play.game === 'night' && play.night ? (
        <>
          {play.phase === 'night-reveal' ? (
            <>
              <HoldCard hold={hold} setHold={setHold} setSeenCard={setSeenCard} lines={[`Your role: ${you?.play?.night?.role ?? 'villager'}`, ...(you?.play?.night?.teammates.length ? ['Fellow wolves are in the room.'] : [])]} />
              <button className="btn" data-testid="card-ready" disabled={!seenCard} onClick={() => act({ kind: 'dummy' })}>
                Hide my role
              </button>
            </>
          ) : null}
          {play.phase === 'night-night' ? (
            you?.play?.spectator ? (
              <p>You are spectating.</p>
            ) : you?.play?.night?.role === 'villager' ? (
              <button className="btn" data-testid="night-dummy" onClick={() => act({ kind: 'dummy' })}>
                Tap the moon
              </button>
            ) : (
              play.night.alive
                .filter((id) => id !== youId)
                .map((id) => (
                  <button key={id} className="vote-btn" data-testid="night-target" onClick={() => act({ kind: 'night', targetId: id })}>
                    {nameOf(id)}
                  </button>
                ))
            )
          ) : null}
          {play.phase === 'night-day' ? (
            <>
              <p>{play.night.announcement}</p>
              {you?.play?.night?.seerResult ? <p>Seer check: {you.play.night.seerResult}</p> : null}
              {isHost ? (
                <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
                  Start the vote
                </button>
              ) : null}
            </>
          ) : null}
          {play.phase === 'night-vote' ? (
            <VotePick
              locked={Boolean(play.night.votes[youId])}
              waitingOn={waitingNames(
                room.players.filter((player) => play.night!.alive.includes(player.id)),
                Object.keys(play.night.votes),
                youId,
              )}
              onSubmit={(targetId) => act({ kind: 'vote', targetId })}
              options={room.players
                .filter((player) => play.night!.alive.includes(player.id))
                .map((player) => ({
                  id: player.id,
                  label: `${player.avatar} ${player.name}`,
                  disabled: player.id === youId,
                  note: player.id === youId ? '(you)' : undefined,
                  testId: 'vote-player',
                }))}
            />
          ) : null}
          {play.phase === 'night-reveal-end' ? (
            <div data-testid="premium-reveal">
              <p>{play.night.announcement}</p>
              <p>{play.night.winner === 'wolves' ? 'Werewolves win' : 'Village wins'}</p>
            </div>
          ) : null}
        </>
      ) : null}

      {submitted && !/reveal|score|talk|night|day/.test(play.phase) ? <p className="muted">Locked in. Waiting for everyone else…</p> : null}
      {isHost && (play.phase.endsWith('-reveal') || play.phase.endsWith('-score') || play.phase === 'blitz-review' || play.phase === 'truths-reveal' || play.phase === 'night-reveal-end') && play.phase !== 'night-reveal' && play.phase !== 'sketch-reveal' && play.phase !== 'faceoff-reveal' && play.phase !== 'oneclue-reveal' ? (
        <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
          {play.phase === 'blitz-review' ? 'Confirm scores' : 'Continue'}
        </button>
      ) : null}
    </section>
  );
}

function EmojiPicker({
  title,
  emojis,
  setEmojis,
  category,
  setCategory,
  query,
  setQuery,
  onSend,
}: {
  title: string;
  emojis: string[];
  setEmojis: (emojis: string[] | ((prev: string[]) => string[])) => void;
  category: string;
  setCategory: (id: string) => void;
  query: string;
  setQuery: (value: string) => void;
  onSend: () => void;
}) {
  const visible = useMemo(() => {
    if (query.trim()) return searchEmojis(query);
    return EMOJI_CATEGORIES.find((item) => item.id === category)?.items ?? [];
  }, [category, query]);

  return (
    <>
      <h3>{title}</h3>
      <div className="emoji-picked" data-testid="emoji-picked">
        {emojis.length === 0 ? <span className="muted">Tap up to 8 emojis. Tap a pick to remove it.</span> : null}
        {emojis.map((emoji, index) => (
          <button
            key={`${emoji}-${index}`}
            className="emoji-chip"
            data-testid="emoji-picked-item"
            onClick={() => setEmojis((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}
          >
            {emoji}
          </button>
        ))}
      </div>
      <div className="row">
        <button className="icon-btn" data-testid="emoji-backspace" onClick={() => setEmojis((prev) => prev.slice(0, -1))}>
          ⌫ Back
        </button>
        <button className="icon-btn" data-testid="emoji-clear" onClick={() => setEmojis([])}>
          Clear
        </button>
      </div>
      <input
        className="field"
        data-testid="emoji-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search pizza, cat, flag…"
      />
      <div className="emoji-tabs" data-testid="emoji-tabs">
        {EMOJI_CATEGORIES.map((item) => (
          <button
            key={item.id}
            className={`emoji-tab ${!query && category === item.id ? 'on' : ''}`}
            data-testid={`emoji-tab-${item.id}`}
            onClick={() => {
              setQuery('');
              setCategory(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="emoji-grid" data-testid="emoji-grid">
        {visible.map((item) => (
          <button
            key={`${item.emoji}-${item.name}`}
            className="emoji-key"
            title={item.name}
            onClick={() => setEmojis((prev) => (prev.length < 8 ? [...prev, item.emoji] : prev))}
          >
            {item.emoji}
          </button>
        ))}
      </div>
      <button className="btn" data-testid="emoji-submit" disabled={emojis.length === 0} onClick={onSend}>
        Send clue
      </button>
    </>
  );
}

function DialReveal({
  left,
  right,
  target,
  guesses,
  deltas,
  players,
}: {
  left: string;
  right: string;
  target: number;
  guesses: Record<string, number>;
  deltas?: Record<string, number>;
  players: PublicRoom['players'];
}) {
  const colorById = new Map(
    players.filter((player) => guesses[player.id] !== undefined).map((player, index) => [player.id, dialPlayerColor(index)]),
  );
  const rows = Object.entries(guesses)
    .map(([id, value]) => ({
      id,
      value,
      off: Math.abs(value - target),
      color: colorById.get(id) ?? dialPlayerColor(0),
      name: players.find((player) => player.id === id)?.name ?? 'Someone',
    }))
    .sort((a, b) => a.off - b.off || a.name.localeCompare(b.name));

  return (
    <div className="stack" data-testid="premium-reveal">
      <p className="small">Gold needle is the target. Dots are each guess.</p>
      <DialFace
        left={left}
        right={right}
        value={target}
        marks={rows.map((row) => ({ value: row.value, label: row.name, color: row.color }))}
      />
      <p className="dial-result" data-testid="dial-target-row">
        <span className="dial-dot" style={{ background: DIAL_TARGET_COLOR }} />
        Target was {target}
      </p>
      {rows.map((row) => (
        <p key={row.id} className="dial-result" data-testid="dial-guess-row">
          <span className="dial-dot" data-testid="dial-guess-dot" style={{ background: row.color }} />
          {row.name} guessed {row.value}
          {deltas ? ` · +${deltas[row.id] ?? 0}` : ''}
          <span className="small muted"> · {row.off} away</span>
        </p>
      ))}
    </div>
  );
}

function SpyHunt({
  room,
  you,
  youId,
  isHost,
  hold,
  setHold,
  setSeenCard,
  act,
  nameOf,
  crossed,
  setCrossed,
  guessing,
  setGuessing,
  accusing,
  setAccusing,
}: {
  room: PublicRoom;
  you: PrivateView | null;
  youId: string;
  isHost: boolean;
  hold: boolean;
  setHold: (value: boolean) => void;
  setSeenCard: (value: boolean) => void;
  act: (payload: PlayPayload) => void;
  nameOf: (id?: string) => string;
  crossed: string[];
  setCrossed: (value: string[]) => void;
  guessing: boolean;
  setGuessing: (value: boolean) => void;
  accusing: boolean;
  setAccusing: (value: boolean) => void;
}) {
  const play = room.play!;
  const spy = play.spy!;
  const card = you?.play?.spy;
  const voting = play.phase === 'spy-accuse' || play.phase === 'spy-final-vote';
  const canGuess = Boolean(card?.isSpy) && (play.phase === 'spy-talk' || play.phase === 'spy-final');
  const blocked = spy.blockedAskId;
  const targets = room.players.filter((player) => player.id !== spy.askerId && player.id !== blocked);

  return (
    <>
      {play.phase !== 'spy-reveal' ? (
        <HoldCard
          hold={hold}
          setHold={setHold}
          setSeenCard={setSeenCard}
          lines={
            card?.isSpy
              ? ['You are the SPY', 'Blend in and figure out the location.']
              : [card?.location ?? 'Secret location', `Role: ${card?.role ?? ''}`, 'Ask questions that prove you know the place without giving it away.']
          }
        >
          {canGuess && hold ? (
            <button
              className="btn secondary"
              data-testid="spy-guess-open"
              onPointerDown={(event) => {
                event.stopPropagation();
                setGuessing(true);
              }}
            >
              I'm the spy — guess the location
            </button>
          ) : null}
        </HoldCard>
      ) : null}

      {spy.paused ? <div className="badge">Timer paused</div> : null}

      {play.phase === 'spy-talk' ? (
        <>
          <p data-testid="spy-now-asking">
            {spy.answeringId ? `${nameOf(spy.answeringId)} is answering ${nameOf(spy.askerId)}` : `Now asking: ${nameOf(spy.askerId)}`}
          </p>
          {spy.askerId === youId && !spy.answeringId ? (
            <div className="stack">
              <p className="small">Tap who you are asking. Questions are out loud.</p>
              {targets.map((player) => (
                <button key={player.id} className="vote-btn" data-testid="spy-ask-player" onClick={() => act({ kind: 'spyAsk', to: player.id })}>
                  {player.avatar} {player.name}
                </button>
              ))}
            </div>
          ) : null}
          {spy.answeringId === youId ? (
            <button className="btn" data-testid="spy-answered" onClick={() => act({ kind: 'spyAnswered' })}>
              I answered
            </button>
          ) : null}
          {blocked && spy.askerId === youId && !spy.answeringId ? (
            <p className="small muted">You cannot ask {nameOf(blocked)} back.</p>
          ) : null}
          {!spy.accusedIds.includes(youId) ? (
            accusing ? (
              <div className="stack">
                <p className="small">Who are you accusing?</p>
                {room.players
                  .filter((player) => player.id !== youId)
                  .map((player) => (
                    <button
                      key={player.id}
                      className="vote-btn"
                      data-testid="spy-accuse-player"
                      onClick={() => {
                        setAccusing(false);
                        act({ kind: 'spyAccuse', targetId: player.id });
                      }}
                    >
                      {player.avatar} {player.name}
                    </button>
                  ))}
                <button className="btn ghost" onClick={() => setAccusing(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button className="btn secondary" data-testid="spy-accuse" onClick={() => setAccusing(true)}>
                Accuse
              </button>
            )
          ) : (
            <p className="small muted">You already used your accusation.</p>
          )}
          {isHost ? (
            <button className="btn secondary" data-testid="skip-timer" onClick={() => act({ kind: 'skipTimer' })}>
              Time's up
            </button>
          ) : null}
        </>
      ) : null}

      {play.phase === 'spy-final' ? (
        <>
          <p>The spy may still guess the location before accusations begin.</p>
          {isHost ? (
            <button className="btn" data-testid="spy-start-final" onClick={() => act({ kind: 'spyStartFinal' })}>
              Start final accusations
            </button>
          ) : (
            <p className="muted">Waiting for the host to start final accusations.</p>
          )}
        </>
      ) : null}

      {play.phase === 'spy-nominate' ? (
        <>
          <p data-testid="spy-nominator">Nominating: {nameOf(spy.nominatorId)}</p>
          {spy.nominatorId === youId
            ? room.players
                .filter((player) => player.id !== youId)
                .map((player) => (
                  <button key={player.id} className="vote-btn" data-testid="spy-nominate" onClick={() => act({ kind: 'spyNominate', targetId: player.id })}>
                    {player.avatar} {player.name}
                  </button>
                ))
            : <p className="muted">Waiting for {nameOf(spy.nominatorId)} to nominate.</p>}
        </>
      ) : null}

      {voting && spy.accusation ? (
        <div className="stack" data-testid="spy-vote">
          <p>
            {nameOf(spy.accusation.accuserId)} accused {nameOf(spy.accusation.suspectId)}.
          </p>
          {youId === spy.accusation.suspectId ? (
            <p className="muted">You are accused. Everyone else votes.</p>
          ) : spy.accusation.votes[youId] !== undefined ? (
            <p className="muted">Vote locked. Waiting for everyone else.</p>
          ) : (
            <>
              <button className="btn" data-testid="spy-vote-yes" onClick={() => act({ kind: 'spyVote', yes: true })}>
                Yes, convict
              </button>
              <button className="btn secondary" data-testid="spy-vote-no" onClick={() => act({ kind: 'spyVote', yes: false })}>
                No
              </button>
            </>
          )}
        </div>
      ) : null}

      {play.phase !== 'spy-reveal' && !voting ? (
        <div className="stack">
          <p className="small">{guessing ? 'Pick the location. A wrong guess ends the round.' : 'Possible locations. Tap to cross one off. Only you see your marks.'}</p>
          <div className="spy-grid" data-testid="spy-locations">
            {spy.locations.map((location) => {
              const off = crossed.includes(location);
              return (
                <button
                  key={location}
                  className={`spy-loc ${off ? 'crossed' : ''}`}
                  data-testid={guessing ? 'spy-guess' : 'spy-location'}
                  onClick={() => {
                    if (guessing) {
                      setGuessing(false);
                      act({ kind: 'spyGuess', location });
                      return;
                    }
                    setCrossed(off ? crossed.filter((item) => item !== location) : [...crossed, location]);
                  }}
                >
                  {location}
                </button>
              );
            })}
          </div>
          {guessing ? (
            <button className="btn ghost" onClick={() => setGuessing(false)}>
              Cancel guess
            </button>
          ) : null}
        </div>
      ) : null}

      {play.phase === 'spy-reveal' ? (
        <div className="stack" data-testid="premium-reveal">
          <p>Location: {spy.location}</p>
          <p>Spy: {nameOf(spy.spyId)}</p>
          {spy.spyGuess ? <p>Spy guessed: {spy.spyGuess}</p> : null}
          {room.players.map((player) => (
            <p key={player.id} className="small" data-testid="spy-role-row">
              {player.name}: {spy.roles?.[player.id] ?? '—'} · +{play.scoreDeltas?.[player.id] ?? 0}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}

function SketchChain({
  room,
  you,
  isHost,
  submitted,
  strokes,
  setStrokes,
  draft,
  setDraft,
  act,
  nameOf,
}: {
  room: PublicRoom;
  you: PrivateView | null;
  isHost: boolean;
  submitted: boolean;
  strokes: Stroke[];
  setStrokes: (strokes: Stroke[]) => void;
  draft: string;
  setDraft: (value: string) => void;
  act: (payload: PlayPayload) => void;
  nameOf: (id?: string) => string;
}) {
  const play = room.play!;
  const sketch = play.sketch!;
  const strokesRef = useRef(strokes);
  const draftRef = useRef(draft);
  const pendingDraw = useRef<Stroke[] | null>(null);
  strokesRef.current = strokes;
  draftRef.current = draft;

  useEffect(() => {
    if (play.phase !== 'sketch-draw') return;
    document.body.classList.add('sketch-drawing');
    return () => document.body.classList.remove('sketch-drawing');
  }, [play.phase]);

  useEffect(() => {
    if (!play.timerEndsAt || submitted) return;
    if (play.phase !== 'sketch-draw' && play.phase !== 'sketch-guess') return;
    const wait = Math.max(0, play.timerEndsAt - Date.now());
    const timer = window.setTimeout(() => {
      if (play.phase === 'sketch-draw') {
        const full = simplifyStrokes(strokesRef.current);
        pendingDraw.current = full;
        act({ kind: 'draw', strokes: full });
      }
      if (play.phase === 'sketch-guess') act({ kind: 'text', text: draftRef.current || 'no guess' });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [play.phase, play.timerEndsAt, submitted]);

  useEffect(() => {
    if (play.phase !== 'sketch-draw' || !pendingDraw.current) return;
    if (play.submittedIds.includes(you?.playerId ?? '')) {
      pendingDraw.current = null;
      return;
    }
    const timer = window.setTimeout(() => {
      if (pendingDraw.current) act({ kind: 'draw', strokes: pendingDraw.current });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [play.phase, play.submittedIds, you?.playerId]);

  const chain = sketch.chains?.[sketch.revealChain ?? 0] ?? [];
  const revealStep = sketch.revealStep ?? 0;
  const current = chain[revealStep];
  const starter = room.players[sketch.revealChain ?? 0];

  return (
    <>
      {play.phase === 'sketch-draw' ? (
        <>
          <p className="sketch-prompt" data-testid="sketch-prompt">Draw: {you?.play?.sketch?.prompt ?? you?.play?.sketch?.guess ?? 'the last guess'}</p>
          <SketchPad strokes={strokes} setStrokes={setStrokes} />
          <button
            className="btn"
            data-testid="sketch-submit"
            disabled={submitted}
            onClick={() => {
              const full = simplifyStrokes(strokesRef.current);
              pendingDraw.current = full;
              act({ kind: 'draw', strokes: full });
            }}
          >
            Done
          </button>
        </>
      ) : null}
      {play.phase === 'sketch-guess' ? (
        <>
          <SketchView strokes={you?.play?.sketch?.strokes ?? []} testId="sketch-guess-drawing" />
          <input className="field" data-testid="sketch-guess" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="What is this?" />
          <button className="btn" data-testid="sketch-guess-submit" disabled={submitted} onClick={() => act({ kind: 'text', text: draft })}>
            Submit guess
          </button>
        </>
      ) : null}
      {play.phase === 'sketch-reveal' && current ? (
        <div className="stack" data-testid="premium-reveal">
          <p className="small">
            Chain {(sketch.revealChain ?? 0) + 1} of {sketch.chains?.length ?? 0} · started by {starter?.name ?? 'Someone'}
          </p>
          <SketchRevealItem step={current} nameOf={nameOf} big />
          {chain.slice(0, revealStep).reverse().map((step, index) => (
            <SketchRevealItem key={`${step.playerId}-${index}`} step={step} nameOf={nameOf} />
          ))}
          {isHost ? (
            <button className="btn" data-testid="sketch-next" onClick={() => act({ kind: 'sketchNext' })}>
              Next
            </button>
          ) : (
            <p className="muted" data-testid="sketch-wait">Waiting for host to tap Next</p>
          )}
        </div>
      ) : null}
      {play.phase === 'sketch-vote' ? (
        <VotePick
          locked={Boolean(play.sketch?.votes[you?.playerId ?? ''])}
          waitingOn={waitingNames(room.players, Object.keys(play.sketch?.votes ?? {}), you?.playerId ?? '')}
          onSubmit={(targetId) => act({ kind: 'vote', targetId })}
          options={room.players.map((player, index) => ({
            id: player.id,
            label: `Chain ${index + 1} · started by ${player.name}`,
            disabled: player.id === (you?.playerId ?? ''),
            note: player.id === (you?.playerId ?? '') ? '(your chain)' : undefined,
            testId: 'vote-player',
          }))}
        />
      ) : null}
    </>
  );
}

function SketchRevealItem({
  step,
  nameOf,
  big,
}: {
  step: { playerId: string; kind: 'prompt' | 'draw' | 'guess'; text?: string; strokes?: Stroke[] };
  nameOf: (id?: string) => string;
  big?: boolean;
}) {
  return (
    <div className={`sketch-reveal ${big ? 'big' : ''}`} data-testid={big ? 'sketch-reveal-current' : 'sketch-reveal-past'}>
      {step.kind === 'prompt' ? <p>{nameOf(step.playerId)}'s prompt: {step.text}</p> : null}
      {step.kind === 'guess' ? <p>{nameOf(step.playerId)} guessed: {step.text}</p> : null}
      {step.kind === 'draw' ? (
        <>
          <p>{nameOf(step.playerId)} drew</p>
          <SketchView strokes={step.strokes ?? []} testId={big ? 'sketch-reveal-drawing' : 'sketch-reveal-drawing-past'} />
        </>
      ) : null}
    </div>
  );
}

function titleFor(phase: string): string {
  if (phase.includes('reveal')) return 'Reveal';
  if (phase.includes('vote')) return 'Vote';
  return 'Your turn';
}

function Timer({ endsAt }: { endsAt: number }) {
  const [left, setLeft] = useState(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
  useEffect(() => {
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  const minutes = Math.floor(left / 60);
  const seconds = String(left % 60).padStart(2, '0');
  return <div className="badge">{left >= 60 ? `${minutes}:${seconds}` : `${left}s`} left</div>;
}

function HoldCard({
  hold,
  setHold,
  setSeenCard,
  lines,
  children,
}: {
  hold: boolean;
  setHold: (value: boolean) => void;
  setSeenCard: (value: boolean) => void;
  lines: string[];
  children?: ReactNode;
}) {
  return (
    <div
      className={`hold-card ${hold ? 'open' : ''}`}
      data-testid="hold-reveal"
      onPointerDown={() => {
        setHold(true);
        setSeenCard(true);
      }}
      onPointerUp={() => setHold(false)}
      onPointerLeave={() => setHold(false)}
    >
      {hold ? (
        <div>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {children}
        </div>
      ) : (
        <p>Hold to reveal</p>
      )}
    </div>
  );
}

function paintSketch(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const pixelW = Math.max(1, Math.round(rect.width * dpr));
  const pixelH = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== pixelW || canvas.height !== pixelH) {
    canvas.width = pixelW;
    canvas.height = pixelH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#f7f4ec';
  ctx.fillRect(0, 0, rect.width, rect.height);
  const sx = rect.width / SKETCH_LOGICAL_WIDTH;
  const sy = rect.height / SKETCH_LOGICAL_HEIGHT;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const scale = Math.min(sx, sy);
  for (const stroke of strokes) {
    const width = Math.max(2, (stroke.width ?? 6) * scale);
    const ink = stroke.color.toLowerCase() === '#f6f3ea' ? '#f7f4ec' : stroke.color;
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = width;
    if (stroke.points.length === 1) {
      const [x, y] = stroke.points[0]!;
      ctx.beginPath();
      ctx.arc(x * sx, y * sy, width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    stroke.points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x * sx, y * sy) : ctx.lineTo(x * sx, y * sy)));
    ctx.stroke();
  }
}

const SKETCH_COLORS = ['#111111', '#f6f3ea', '#8b90a5', '#8a5a32', '#ff5a6a', '#ff8a3d', '#ffc857', '#9be37a', '#2f9e62', '#7ec8ff', '#3d6bff', '#9b6bff', '#ff7ad9', '#f0c2a0', '#c9845a', '#6b3f2a'];

function SketchPad({ strokes, setStrokes }: { strokes: Stroke[]; setStrokes: (strokes: Stroke[]) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const strokesRef = useRef(strokes);
  const [color, setColor] = useState('#ff5a6a');
  const [width, setWidth] = useState(6);
  strokesRef.current = strokes;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const redraw = () => paintSketch(canvas, strokesRef.current);
    redraw();
    const frame = window.requestAnimationFrame(redraw);
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [strokes]);
  function pos(event: { currentTarget: HTMLCanvasElement; clientX: number; clientY: number }): [number, number] {
    const rect = event.currentTarget.getBoundingClientRect();
    return [((event.clientX - rect.left) / rect.width) * SKETCH_LOGICAL_WIDTH, ((event.clientY - rect.top) / rect.height) * SKETCH_LOGICAL_HEIGHT];
  }
  function commit(next: Stroke[]) {
    strokesRef.current = next;
    setStrokes(next);
    if (ref.current) paintSketch(ref.current, next);
  }
  return (
    <div className="sketch-pad">
      <canvas
        ref={ref}
        className="sketch draw"
        data-testid="sketch-canvas"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          drawing.current = true;
          commit([...strokesRef.current, { color, width, points: [pos(event)] }]);
        }}
        onPointerMove={(event) => {
          if (!drawing.current) return;
          event.preventDefault();
          const next = strokesRef.current.map((stroke, index) => (index === strokesRef.current.length - 1 ? { ...stroke, points: [...stroke.points, pos(event)] } : stroke));
          commit(next);
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
        onPointerCancel={() => {
          drawing.current = false;
        }}
      />
      <div className="sketch-tools">
        <div className="sketch-widths" data-testid="sketch-widths">
          {[
            [3, 'Thin'],
            [6, 'Medium'],
            [11, 'Thick'],
          ].map(([size, label]) => (
            <button
              key={size}
              type="button"
              className={`sketch-width ${width === size ? 'on' : ''}`}
              data-testid={`sketch-width-${size}`}
              aria-label={String(label)}
              aria-pressed={width === size}
              onClick={() => setWidth(Number(size))}
            >
              <i style={{ width: Number(size) + 4, height: Number(size) + 4, background: color }} />
            </button>
          ))}
        </div>
        <div className="sketch-colors" data-testid="sketch-colors">
          {SKETCH_COLORS.map((item) => (
            <button
              key={item}
              type="button"
              className={`sketch-swatch ${color === item ? 'on' : ''}`}
              data-testid="sketch-swatch"
              aria-label={item}
              aria-pressed={color === item}
              style={{ background: item }}
              onClick={() => setColor(item)}
            />
          ))}
        </div>
        <div className="row">
          <button className="icon-btn" onClick={() => commit(strokesRef.current.slice(0, -1))}>
            Undo
          </button>
          <button className="icon-btn" onClick={() => commit([])}>
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}

function SketchView({ strokes, testId }: { strokes: Stroke[]; testId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const redraw = () => paintSketch(canvas, strokes);
    redraw();
    const frame = window.requestAnimationFrame(redraw);
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [strokes]);
  return <canvas ref={ref} className="sketch view" data-testid={testId} data-strokes={strokes.length} />;
}

function RankReveal({
  room,
  rankerId,
  criterion,
  secret,
  guesses,
  deltas,
}: {
  room: PublicRoom;
  rankerId: string;
  criterion: string;
  secret: string[];
  guesses: Record<string, string[]>;
  deltas: Record<string, number>;
}) {
  const ranker = room.players.find((player) => player.id === rankerId);
  const guessers = room.players.filter((player) => player.id !== rankerId);
  return (
    <div className="stack rank-reveal" data-testid="premium-reveal">
      <section className="rank-card real" data-testid="rank-real">
        <div className="kicker">Real ranking</div>
        <h3>
          {ranker?.avatar} {ranker?.name ?? 'Ranker'}&apos;s real ranking
        </h3>
        <p className="small muted">{criterion}</p>
        <ol className="rank-real-list">
          {secret.map((item, index) => (
            <li key={item}>
              <span className="rank-num">{index + 1}</span>
              <strong>{item}</strong>
            </li>
          ))}
        </ol>
      </section>
      {guessers.map((player) => {
        const guess = guesses[player.id] ?? [];
        const marks = rankMarks(secret, guess);
        const points = scoreRank(secret, guess);
        return (
          <section key={player.id} className="rank-card" data-testid="rank-guess-card">
            <div className="spread">
              <strong>
                {player.avatar} {player.name}
              </strong>
              <span className="badge" data-testid="rank-points">
                +{deltas[player.id] ?? points} pts
              </span>
            </div>
            <p className="small muted">
              {marks.filter(Boolean).length} of {secret.length} spots right · {RANK_POSITION_POINTS} pts each
            </p>
            <ol className="rank-guess-list">
              {guess.map((item, index) => {
                const ok = marks[index];
                return (
                  <li key={`${player.id}-${index}`} className={ok ? 'rank-hit' : 'rank-miss'} data-testid={ok ? 'rank-hit' : 'rank-miss'}>
                    <span className="rank-mark" aria-hidden="true">
                      {ok ? '✓' : '✗'}
                    </span>
                    <div>
                      <strong>
                        {index + 1}. {item}
                      </strong>
                      {!ok ? <div className="small muted">Correct: {secret[index]}</div> : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function RankList({ order, setOrder }: { order: string[]; setOrder: (order: string[]) => void }) {
  return (
    <div className="stack">
      {order.map((item, index) => (
        <div key={item} className="player-pill">
          <span>
            {index + 1}. {item}
          </span>
          <div className="row">
            <button className="icon-btn" disabled={index === 0} onClick={() => {
              const next = order.slice();
              [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
              setOrder(next);
            }}>
              ↑
            </button>
            <button className="icon-btn" disabled={index === order.length - 1} onClick={() => {
              const next = order.slice();
              [next[index + 1], next[index]] = [next[index]!, next[index + 1]!];
              setOrder(next);
            }}>
              ↓
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
