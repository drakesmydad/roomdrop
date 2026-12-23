import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { haptic, setMuted, sfx } from './audio';
import { recapText } from './awards';
import { pickLie } from './games/fakeIt';
import { bootstrapDiscord } from './net/discord';
import { joinUrl } from './net/transport';
import { AVATARS, allPacks, decodePack, emptyCustomPack, encodePack, sharePackUrl } from './packs';
import { session } from './session';
import { loadPersist, loadSession, savePersist } from './storage';
import type { GameId, Pack, PublicRoom } from './types';

type Screen = 'home' | 'host' | 'join' | 'packs' | 'builder' | 'play';

const GAME_META: Record<GameId, { name: string; blurb: string; theme: string }> = {
  odd: { name: 'Odd One Out', blurb: 'Word bluffing + chaos twists', theme: 'theme-odd' },
  fake: { name: 'Fake It', blurb: 'Trivia lies and fill-in-the-blank', theme: 'theme-fake' },
  hot: { name: 'Hot Seat', blurb: 'Most Likely To, secretly', theme: 'theme-hot' },
};

export default function App() {
  const persist0 = loadPersist();
  const [screen, setScreen] = useState<Screen>('home');
  const [name, setName] = useState(persist0.lastName);
  const [avatar, setAvatar] = useState(persist0.lastAvatar);
  const [code, setCode] = useState('');
  const [muted, setMutedState] = useState(persist0.muted);
  const [familyFilter, setFamilyFilter] = useState(persist0.familyFilter);
  const [customPacks, setCustomPacks] = useState<Pack[]>(persist0.customPacks);
  const [tick, setTick] = useState(0);
  const [modal, setModal] = useState<'pass' | 'guidelines' | null>(null);
  const [builder, setBuilder] = useState<Pack>(emptyCustomPack());
  const [importCode, setImportCode] = useState('');
  const [qr, setQr] = useState('');
  const [hold, setHold] = useState(false);
  const [seenCard, setSeenCard] = useState(false);
  const [draft, setDraft] = useState('');
  const [discordNote, setDiscordNote] = useState('');

  useEffect(() => session.subscribe(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    setMuted(muted);
    savePersist({ customPacks, muted, familyFilter, lastName: name, lastAvatar: avatar });
    session.setCustomPacks(customPacks);
  }, [customPacks, muted, familyFilter, name, avatar]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    const pack = params.get('pack');
    if (room) {
      setCode(room.toUpperCase());
      setScreen('join');
    }
    if (pack) {
      try {
        const decoded = decodePack(pack);
        setCustomPacks((prev) => [...prev.filter((item) => item.id !== decoded.id), decoded]);
      } catch {
        /* ignore bad pack links */
      }
    }
    const saved = loadSession();
    if (saved && !room) {
      setName(saved.name);
      setAvatar(saved.avatar);
    }
    void bootstrapDiscord().then((info) => {
      if (info.inDiscord) setDiscordNote('Discord Activity mode');
    });
  }, []);

  const room = session.room;
  const you = session.you;
  const theme = room ? GAME_META[room.settings.game].theme : 'theme-odd';

  useEffect(() => {
    if (!room?.code) {
      setQr('');
      return;
    }
    void QRCode.toDataURL(joinUrl(room.code), { margin: 1, width: 280, color: { dark: '#0E101A', light: '#FFFFFF' } }).then(setQr);
  }, [room?.code]);

  useEffect(() => {
    setHold(false);
    setSeenCard(false);
    setDraft('');
  }, [room?.phase, room?.round]);

  const packs = useMemo(() => allPacks(customPacks), [customPacks]);

  function persistName() {
    savePersist({ customPacks, muted, familyFilter, lastName: name, lastAvatar: avatar });
  }

  async function startHost(demo = false) {
    persistName();
    await session.hostRoom(name || 'Host', avatar, demo);
    setScreen('play');
  }

  async function startJoin() {
    persistName();
    await session.joinRoom(code, name || 'Guest', avatar);
    setScreen('play');
  }

  function toggleMute() {
    setMutedState((value) => !value);
    sfx.tap();
  }

  if (screen === 'play' && room) {
    return (
      <div className={`app ${theme}`} data-tick={tick}>
        <PlayScreen
          room={room}
          youId={session.playerId}
          isHost={session.isHost}
          card={you?.oddCard}
          hold={hold}
          setHold={setHold}
          seenCard={seenCard}
          setSeenCard={setSeenCard}
          draft={draft}
          setDraft={setDraft}
          qr={qr}
          error={session.error}
          muted={muted}
          onMute={toggleMute}
          onLeave={() => {
            session.leave();
            setScreen('home');
          }}
          onPass={() => setModal('pass')}
          onGuidelines={() => setModal('guidelines')}
        />
        {modal ? <Modals kind={modal} onClose={() => setModal(null)} /> : null}
      </div>
    );
  }

  return (
    <div className={`app ${theme}`}>
      <header className="topbar spread">
        <div className="brand">
          ROOM<span>DROP</span>
        </div>
        <div className="row">
          <button className="icon-btn" onClick={toggleMute} aria-label="Mute">
            {muted ? 'Muted' : 'Sound'}
          </button>
          <button className="icon-btn" onClick={() => setModal('pass')}>
            Pass
          </button>
        </div>
      </header>

      {screen === 'home' && (
        <>
          <section className="card hero stack">
            <div className="kicker">Group Party Games</div>
            <h1>Scan QR, Play on Your Phone</h1>
            <p className="muted">Three games. One room. Zero downloads. Host a night, or demo it solo with bots.</p>
            {discordNote ? <div className="badge">{discordNote}</div> : null}
          </section>
          <div className="stack">
            <button className="btn" data-testid="home-host" onClick={() => setScreen('host')}>
              Host a Room
            </button>
            <button className="btn secondary" data-testid="home-join" onClick={() => setScreen('join')}>
              Join with Code
            </button>
            <button
              className="btn ghost"
              data-testid="home-demo"
              onClick={() => {
                persistName();
                void session.hostRoom(name || 'Host', avatar, true).then(() => setScreen('play'));
              }}
            >
              Quick Demo (Solo + 3 Bots)
            </button>
            <button className="btn ghost" data-testid="home-packs" onClick={() => setScreen('packs')}>
              Packs & Custom Builder
            </button>
            <button className="btn ghost" onClick={() => setModal('guidelines')}>
              Report / Community Guidelines
            </button>
          </div>
        </>
      )}

      {(screen === 'host' || screen === 'join') && (
        <section className="card stack">
          <h2>{screen === 'host' ? 'Host a Room' : 'Join a Room'}</h2>
          {screen === 'join' && (
            <input
              className="field"
              data-testid="join-code"
              placeholder="Room code"
              value={code}
              maxLength={4}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          )}
          <input
            className="field"
            data-testid="nickname"
            placeholder="Nickname"
            value={name}
            maxLength={16}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="avatars">
            {AVATARS.map((item) => (
              <button key={item} className={`avatar-pick ${avatar === item ? 'on' : ''}`} onClick={() => setAvatar(item)}>
                {item}
              </button>
            ))}
          </div>
          {session.error ? <div className="notice">{session.error}</div> : null}
          {screen === 'host' ? (
            <>
              <button className="btn" data-testid="create-room" disabled={session.connecting} onClick={() => void startHost(false)}>
                Create Room
              </button>
              <button className="btn secondary" data-testid="create-demo" disabled={session.connecting} onClick={() => void startHost(true)}>
                Quick Demo (Solo + 3 Bots)
              </button>
            </>
          ) : (
            <button className="btn" data-testid="join-room" disabled={session.connecting || code.length < 4} onClick={() => void startJoin()}>
              Join Live
            </button>
          )}
          <button className="btn ghost" onClick={() => setScreen('home')}>
            Back
          </button>
        </section>
      )}

      {screen === 'packs' && (
        <PacksScreen
          packs={packs}
          familyFilter={familyFilter}
          setFamilyFilter={setFamilyFilter}
          importCode={importCode}
          setImportCode={setImportCode}
          onImport={() => {
            try {
              const pack = decodePack(importCode);
              setCustomPacks((prev) => [...prev.filter((item) => item.id !== pack.id), pack]);
              setImportCode('');
            } catch {
              session.error = 'Could not import that pack code';
            }
          }}
          onNew={() => {
            setBuilder(emptyCustomPack());
            setScreen('builder');
          }}
          onEdit={(pack) => {
            setBuilder(pack);
            setScreen('builder');
          }}
          onBack={() => setScreen('home')}
        />
      )}

      {screen === 'builder' && (
        <BuilderScreen
          pack={builder}
          setPack={setBuilder}
          familyFilter={familyFilter}
          onSave={() => {
            setCustomPacks((prev) => [...prev.filter((item) => item.id !== builder.id), { ...builder, custom: true }]);
            setScreen('packs');
          }}
          onBack={() => setScreen('packs')}
        />
      )}

      {modal ? <Modals kind={modal} onClose={() => setModal(null)} /> : null}
    </div>
  );
}

function PlayScreen(props: {
  room: PublicRoom;
  youId: string;
  isHost: boolean;
  card?: { display: string; category: string; role: string; decoy: boolean };
  hold: boolean;
  setHold: (value: boolean) => void;
  seenCard: boolean;
  setSeenCard: (value: boolean) => void;
  draft: string;
  setDraft: (value: string) => void;
  qr: string;
  error: string | null;
  muted: boolean;
  onMute: () => void;
  onLeave: () => void;
  onPass: () => void;
  onGuidelines: () => void;
}) {
  const { room, youId, isHost } = props;
  const me = room.players.find((player) => player.id === youId);
  const game = GAME_META[room.settings.game];

  return (
    <>
      <header className="topbar spread">
        <div>
          <div className="brand">
            ROOM<span>DROP</span>
          </div>
          <div className="small muted">
            {room.code} · {game.name}
          </div>
        </div>
        <div className="row">
          <button className="icon-btn" onClick={props.onMute}>
            {props.muted ? 'Muted' : 'Sound'}
          </button>
          <button className="icon-btn" onClick={props.onLeave}>
            Leave
          </button>
        </div>
      </header>

      {props.error ? <div className="notice">{props.error}</div> : null}

      {room.phase === 'lobby' && (
        <Lobby room={room} isHost={isHost} qr={props.qr} onPass={props.onPass} onGuidelines={props.onGuidelines} />
      )}

      {room.phase === 'odd-reveal' && (
        <section className="card stack">
          <div className="kicker">Hold to Reveal</div>
          <h2>Your secret card</h2>
          <div
            className={`hold-card ${props.hold ? 'open' : ''}`}
            data-testid="hold-reveal"
            onPointerDown={() => {
              props.setHold(true);
              props.setSeenCard(true);
              sfx.reveal();
              haptic(20);
            }}
            onPointerUp={() => props.setHold(false)}
            onPointerLeave={() => props.setHold(false)}
          >
            {props.hold && props.card ? (
              <div>
                <div className="kicker">{props.card.category}</div>
                <h2>{props.card.display}</h2>
                <p className="muted">{props.card.decoy ? 'Trust nobody. Maybe not even this word.' : 'Keep this off nearby screens.'}</p>
              </div>
            ) : (
              <div>
                <h2>Hold</h2>
                <p className="muted">Press and hold so shoulder-surfers see nothing.</p>
              </div>
            )}
          </div>
          <button className="btn" data-testid="card-ready" disabled={!props.seenCard} onClick={() => session.act({ type: 'readyReveal' })}>
            I memorized it
          </button>
        </section>
      )}

      {room.phase === 'odd-clue' && room.odd && (
        <CluePhase room={room} youId={youId} isHost={isHost} draft={props.draft} setDraft={props.setDraft} />
      )}

      {room.phase === 'odd-vote' && (
        <VotePlayers
          title="Who is the Odd One Out?"
          room={room}
          youId={youId}
          voted={Boolean(room.odd?.votes[youId])}
          onVote={(id) => session.act({ type: 'submitVote', targetId: id })}
        />
      )}

      {room.phase === 'odd-reveal-imposter' && room.odd && (
        <section className="card stack" data-testid="odd-reveal">
          <div className="kicker">The Reveal</div>
          {room.odd.noImposter ? (
            <h2>Chaos! There was no Odd One Out.</h2>
          ) : (
            <h2>
              Odd One Out:{' '}
              {room.players
                .filter((player) => room.odd?.revealedImposterIds?.includes(player.id))
                .map((player) => player.name)
                .join(' & ')}
            </h2>
          )}
          <p>Secret word: {room.odd.secretWord}</p>
          {room.odd.tally?.tie ? <p className="muted">Tie vote — nobody was locked in.</p> : null}
          {isHost ? (
            <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
              Continue
            </button>
          ) : (
            <p className="muted">Waiting on the host…</p>
          )}
        </section>
      )}

      {room.phase === 'odd-guess' && (
        <section className="card stack">
          <div className="kicker">Last Chance Steal</div>
          <h2>Guess the secret word</h2>
          {room.odd?.revealedImposterIds?.includes(youId) ? (
            <>
              <input className="field" data-testid="odd-guess" value={props.draft} onChange={(event) => props.setDraft(event.target.value)} />
              <button className="btn" onClick={() => session.act({ type: 'submitGuess', text: props.draft })}>
                Steal the round
              </button>
            </>
          ) : (
            <p className="muted">The Odd One Out is guessing…</p>
          )}
          {isHost ? (
            <button className="btn ghost" onClick={() => session.act({ type: 'continue' })}>
              Skip guess
            </button>
          ) : null}
        </section>
      )}

      {room.phase === 'odd-score' && room.odd && <ScorePhase room={room} deltas={room.odd.scoreDeltas} isHost={isHost} extra={room.odd.steal ? 'Steal successful!' : undefined} />}

      {room.phase === 'fake-write' && room.fake && (
        <section className="card stack">
          <div className="kicker">{room.fake.prompt.kind === 'trivia' ? 'Weird Real Trivia' : 'Fill in the blank'}</div>
          <h2>{room.fake.prompt.prompt}</h2>
          {room.fake.submittedIds.includes(youId) ? (
            <p className="muted">Lie locked. Waiting on the room…</p>
          ) : (
            <>
              <textarea className="field" data-testid="fake-input" value={props.draft} onChange={(event) => props.setDraft(event.target.value)} />
              <button
                className="btn secondary"
                data-testid="give-lie"
                onClick={() => props.setDraft(pickLie(room.fake!.prompt, [props.draft], Math.random))}
              >
                Give Me a Lie
              </button>
              <button className="btn" data-testid="fake-submit" onClick={() => session.act({ type: 'submitFake', text: props.draft })}>
                Submit fake
              </button>
            </>
          )}
        </section>
      )}

      {room.phase === 'fake-vote' && room.fake?.answers && (
        <section className="card stack">
          <div className="kicker">Vote</div>
          <h2>{room.fake.prompt.kind === 'trivia' ? 'Which answer is real?' : 'Which lie is funniest?'}</h2>
          {room.fake.answers.map((answer) => (
            <button
              key={answer.id}
              className="vote-btn"
              data-testid="fake-answer"
              disabled={answer.authorId === youId || Boolean(room.fake?.votes[youId])}
              onClick={() => session.act({ type: 'submitFakeVote', answerId: answer.id })}
            >
              {answer.text}
            </button>
          ))}
        </section>
      )}

      {(room.phase === 'fake-reveal' || room.phase === 'fake-score') && room.fake && (
        <section className="card stack" data-testid="fake-reveal">
          <div className="kicker">Who fooled whom</div>
          <h2>{room.fake.prompt.prompt}</h2>
          {room.fake.prompt.answer ? <p>Truth: {room.fake.prompt.answer}</p> : null}
          {room.fake.answers?.map((answer) => {
            const author = room.players.find((player) => player.id === answer.authorId);
            const votes = Object.values(room.fake?.votes ?? {}).filter((id) => id === answer.id).length;
            return (
              <div key={answer.id} className="score-row">
                <span>
                  {answer.isTruth ? 'TRUTH' : `${author?.avatar ?? ''} ${author?.name ?? 'Unknown'}`} — {answer.text}
                </span>
                <strong>{votes}</strong>
              </div>
            );
          })}
          {room.phase === 'fake-reveal' && isHost ? (
            <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
              Scoreboard
            </button>
          ) : null}
          {room.phase === 'fake-score' ? <ScorePhase room={room} deltas={room.fake.scoreDeltas} isHost={isHost} /> : null}
        </section>
      )}

      {room.phase === 'hot-vote' && room.hot && (
        <VotePlayers
          title={room.hot.prompt}
          room={room}
          youId={youId}
          allowSelf
          voted={Boolean(room.hot.votes[youId])}
          onVote={(id) => session.act({ type: 'submitHotVote', targetId: id })}
        />
      )}

      {room.phase === 'hot-reveal' && room.hot && (
        <section className="card stack" data-testid="hot-reveal">
          <div className="kicker">Hot Seat</div>
          <h2>
            {room.players.find((player) => player.id === room.hot?.winnerId)?.avatar}{' '}
            {room.players.find((player) => player.id === room.hot?.winnerId)?.name} is in the Hot Seat
          </h2>
          {room.players.map((player) => (
            <div key={player.id} className="score-row">
              <span>
                {player.avatar} {player.name}
              </span>
              <strong>
                {room.hot?.tally?.counts[player.id] ?? 0} · {room.hot?.tally?.percentages[player.id] ?? 0}%
              </strong>
            </div>
          ))}
          <p className="muted">Voters stay hidden until the twist.</p>
          {isHost ? (
            <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
              Hot Seat Twist
            </button>
          ) : null}
        </section>
      )}

      {room.phase === 'hot-guess' && room.hot && (
        <section className="card stack">
          <div className="kicker">Bonus guess</div>
          <h2>Name one person who voted for you</h2>
          {room.hot.winnerId === youId ? (
            room.players
              .filter((player) => player.id !== youId)
              .map((player) => (
                <button key={player.id} className="vote-btn" data-testid="hot-guess" onClick={() => session.act({ type: 'submitHotGuess', targetId: player.id })}>
                  {player.avatar} {player.name}
                </button>
              ))
          ) : (
            <p className="muted">The winner is guessing…</p>
          )}
        </section>
      )}

      {room.phase === 'hot-score' && room.hot && (
        <section className="card stack">
          <h2>{room.hot.guessCorrect ? 'Called it!' : 'Voters exposed'}</h2>
          {room.players.map((player) => (
            <div key={player.id} className="score-row">
              <span>
                {player.avatar} {player.name} voted {room.players.find((item) => item.id === room.hot?.votes[player.id])?.name}
              </span>
            </div>
          ))}
          <ScorePhase room={room} deltas={room.hot.scoreDeltas} isHost={isHost} />
        </section>
      )}

      {room.phase === 'awards' && room.awards && (
        <section className="card awards-card stack" data-testid="awards">
          <div className="kicker">End of Night</div>
          <h2>RoomDrop Awards</h2>
          {[room.awards.bestLiar, room.awards.sharpestDetective, room.awards.mostSus, room.awards.comedyMvp].map((award) => (
            <div key={award.title} className="award">
              <div>
                <div className="small muted">{award.title}</div>
                <strong>
                  {award.avatar} {award.name}
                </strong>
              </div>
              <span className="small">{award.detail}</span>
            </div>
          ))}
          {room.awards.scores.map((row) => (
            <div key={row.id} className="score-row">
              <span>
                {row.avatar} {row.name}
              </span>
              <strong>{row.score}</strong>
            </div>
          ))}
          <button
            className="btn"
            data-testid="copy-recap"
            onClick={() => void navigator.clipboard.writeText(recapText(room.awards!, room.code))}
          >
            Copy Recap
          </button>
          {isHost ? (
            <button className="btn secondary" onClick={() => session.act({ type: 'backToLobby' })}>
              Back to lobby
            </button>
          ) : null}
        </section>
      )}

      <div className="small muted center">{me ? `${me.avatar} ${me.name}` : 'Spectator'}</div>
    </>
  );
}

function Lobby({
  room,
  isHost,
  qr,
  onPass,
  onGuidelines,
}: {
  room: PublicRoom;
  isHost: boolean;
  qr: string;
  onPass: () => void;
  onGuidelines: () => void;
}) {
  const link = joinUrl(room.code);
  return (
    <>
      <section className="card stack">
        <div className="kicker">Room code</div>
        <div className="code" data-testid="room-code">
          {room.code}
        </div>
        {qr ? (
          <div className="qr-wrap">
            <img data-testid="qr-code" src={qr} alt={`QR code to join room ${room.code}`} />
          </div>
        ) : null}
        <div className="grid-2">
          <button className="btn secondary" data-testid="copy-link" onClick={() => void navigator.clipboard.writeText(link)}>
            Copy Link
          </button>
          <button
            className="btn secondary"
            onClick={() => {
              if (navigator.share) void navigator.share({ title: 'RoomDrop', url: link, text: `Join ${room.code}` });
              else void navigator.clipboard.writeText(link);
            }}
          >
            Share
          </button>
        </div>
      </section>

      <section className="card stack">
        <div className="spread">
          <h3>Players</h3>
          <span className="muted">{room.players.length}/12</span>
        </div>
        <div className="player-list">
          {room.players.map((player) => (
            <div key={player.id} className="player-pill">
              <span>
                {player.avatar} {player.name} {player.isHost ? '· Host' : ''} {player.isBot ? '· Bot' : ''}
              </span>
              {isHost && !player.isHost ? (
                <button className="icon-btn" data-testid="kick" onClick={() => session.act({ type: 'kick', playerId: player.id })}>
                  Kick
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {isHost ? (
          <button className="btn secondary" data-testid="add-bot" onClick={() => session.act({ type: 'addBot' })}>
            + Add Bot
          </button>
        ) : null}
      </section>

      {isHost ? (
        <section className="card stack">
          <h3>Pick a game</h3>
          {(Object.keys(GAME_META) as GameId[]).map((id) => (
            <button
              key={id}
              className={`game-card ${room.settings.game === id ? 'on' : ''}`}
              data-testid={`game-${id}`}
              onClick={() => session.act({ type: 'setGame', game: id })}
            >
              <strong>{GAME_META[id].name}</strong>
              <div className="muted small">{GAME_META[id].blurb}</div>
            </button>
          ))}
          <h3>Packs</h3>
          {allPacks(session.customPacks).map((pack) => {
            const on = room.settings.packIds.includes(pack.id);
            return (
              <button
                key={pack.id}
                className={`game-card ${on ? 'on' : ''}`}
                onClick={() => {
                  const next = on ? room.settings.packIds.filter((id) => id !== pack.id) : [...room.settings.packIds, pack.id];
                  session.act({ type: 'setPacks', packIds: next });
                }}
              >
                <div className="spread">
                  <strong>{pack.name}</strong>
                  <span>
                    {pack.adult ? <span className="badge adult">18+</span> : null}{' '}
                    {pack.tier === 'host' ? <span className="badge host">Host Pass · Preview unlocked</span> : <span className="badge">Free</span>}
                  </span>
                </div>
              </button>
            );
          })}
          {room.settings.game === 'odd' ? (
            <div className="stack">
              <Toggle label="Decoy Word" on={room.settings.twists.decoy} onClick={() => session.act({ type: 'setTwists', twists: { decoy: !room.settings.twists.decoy } })} />
              <Toggle
                label="Double Imposter (6+)"
                on={room.settings.twists.doubleImposter}
                onClick={() => session.act({ type: 'setTwists', twists: { doubleImposter: !room.settings.twists.doubleImposter } })}
              />
              <Toggle label="Chaos Mode" on={room.settings.twists.chaos} onClick={() => session.act({ type: 'setTwists', twists: { chaos: !room.settings.twists.chaos } })} />
              <Toggle
                label="Text Clues"
                on={room.settings.twists.textClues}
                onClick={() => session.act({ type: 'setTwists', twists: { textClues: !room.settings.twists.textClues } })}
              />
            </div>
          ) : null}
          <Toggle
            label="Family-Friendly Filter"
            on={room.settings.familyFilter}
            onClick={() => session.act({ type: 'setFilter', familyFilter: !room.settings.familyFilter })}
          />
          <button className="btn" data-testid="start-round" onClick={() => session.act({ type: 'startRound' })}>
            Start Round
          </button>
          <button className="btn ghost" data-testid="end-night" onClick={() => session.act({ type: 'endNight' })}>
            End Night · Awards
          </button>
          <button className="btn ghost" onClick={onPass}>
            Host Pass Preview
          </button>
          <button className="btn ghost" onClick={onGuidelines}>
            Community Guidelines
          </button>
        </section>
      ) : (
        <p className="muted center">Waiting for the host to start…</p>
      )}
    </>
  );
}

function CluePhase({
  room,
  youId,
  isHost,
  draft,
  setDraft,
}: {
  room: PublicRoom;
  youId: string;
  isHost: boolean;
  draft: string;
  setDraft: (value: string) => void;
}) {
  const currentId = room.odd?.clueOrder[room.odd.clueIndex];
  const current = room.players.find((player) => player.id === currentId);
  return (
    <section className="card stack">
      <div className="kicker">Clue phase · {room.odd?.category}</div>
      <h2>{room.settings.twists.textClues ? 'One-word clues' : 'Say it out loud'}</h2>
      <p>
        Turn: {current?.avatar} {current?.name}
      </p>
      {Object.entries(room.odd?.clues ?? {}).map(([id, clue]) => {
        const player = room.players.find((item) => item.id === id);
        return (
          <div key={id} className="score-row">
            <span>
              {player?.avatar} {player?.name}
            </span>
            <strong>{clue}</strong>
          </div>
        );
      })}
      {room.settings.twists.textClues && currentId === youId ? (
        <>
          <input className="field" data-testid="clue-input" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="One word" />
          <button className="btn" data-testid="clue-submit" onClick={() => session.act({ type: 'submitClue', text: draft })}>
            Drop clue
          </button>
        </>
      ) : null}
      {!room.settings.twists.textClues && isHost ? (
        <button className="btn" data-testid="next-clue" onClick={() => session.act({ type: 'nextClue' })}>
          Next speaker
        </button>
      ) : null}
    </section>
  );
}

function VotePlayers({
  title,
  room,
  youId,
  voted,
  allowSelf,
  onVote,
}: {
  title: string;
  room: PublicRoom;
  youId: string;
  voted: boolean;
  allowSelf?: boolean;
  onVote: (id: string) => void;
}) {
  return (
    <section className="card stack">
      <div className="kicker">Secret vote</div>
      <h2>{title}</h2>
      {room.players
        .filter((player) => allowSelf || player.id !== youId)
        .map((player) => (
          <button key={player.id} className="vote-btn" data-testid="vote-player" disabled={voted} onClick={() => onVote(player.id)}>
            <span>{player.avatar}</span>
            <strong>{player.name}</strong>
          </button>
        ))}
      {voted ? <p className="muted">Vote locked.</p> : null}
    </section>
  );
}

function ScorePhase({
  room,
  deltas,
  isHost,
  extra,
}: {
  room: PublicRoom;
  deltas?: Record<string, number>;
  isHost: boolean;
  extra?: string;
}) {
  return (
    <section className="card stack" data-testid="scoreboard">
      <div className="kicker">Scoreboard</div>
      {extra ? <h2>{extra}</h2> : <h2>Round {room.round}</h2>}
      {room.players
        .slice()
        .sort((a, b) => (room.scores[b.id] ?? 0) - (room.scores[a.id] ?? 0))
        .map((player) => (
          <div key={player.id} className="score-row">
            <span>
              {player.avatar} {player.name}
            </span>
            <strong>
              {room.scores[player.id] ?? 0}{' '}
              <span className="muted">{deltas?.[player.id] ? `+${deltas[player.id]}` : ''}</span>
            </strong>
          </div>
        ))}
      {isHost ? (
        <div className="stack">
          <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
            Back to lobby
          </button>
          <button className="btn ghost" data-testid="end-night" onClick={() => session.act({ type: 'endNight' })}>
            End Night · Awards
          </button>
        </div>
      ) : (
        <p className="muted">Waiting for the host…</p>
      )}
    </section>
  );
}

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <div className="toggle">
      <span>{label}</span>
      <button className={`switch ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
        <i />
      </button>
    </div>
  );
}

function PacksScreen(props: {
  packs: Pack[];
  familyFilter: boolean;
  setFamilyFilter: (value: boolean) => void;
  importCode: string;
  setImportCode: (value: string) => void;
  onImport: () => void;
  onNew: () => void;
  onEdit: (pack: Pack) => void;
  onBack: () => void;
}) {
  return (
    <section className="card stack" data-testid="packs-screen">
      <h2>Packs</h2>
      <p className="muted">Test Preview: All Packs & Twists Unlocked</p>
      {props.packs.map((pack) => (
        <div key={pack.id} className="pack-row">
          <div>
            <strong>{pack.name}</strong>
            <div className="small muted">{pack.blurb}</div>
          </div>
          <div className="row">
            {pack.adult ? <span className="badge adult">18+</span> : null}
            {pack.custom ? (
              <button className="icon-btn" onClick={() => props.onEdit(pack)}>
                Edit
              </button>
            ) : null}
          </div>
        </div>
      ))}
      <Toggle label="Family-Friendly Filter" on={props.familyFilter} onClick={() => props.setFamilyFilter(!props.familyFilter)} />
      <button className="btn" data-testid="new-pack" onClick={props.onNew}>
        Custom Pack Builder
      </button>
      <input className="field" placeholder="Paste pack code" value={props.importCode} onChange={(event) => props.setImportCode(event.target.value)} />
      <button className="btn secondary" onClick={props.onImport}>
        Import Pack
      </button>
      <button className="btn ghost" onClick={props.onBack}>
        Back
      </button>
    </section>
  );
}

function BuilderScreen({
  pack,
  setPack,
  familyFilter,
  onSave,
  onBack,
}: {
  pack: Pack;
  setPack: (pack: Pack) => void;
  familyFilter: boolean;
  onSave: () => void;
  onBack: () => void;
}) {
  const [share, setShare] = useState('');
  return (
    <section className="card stack" data-testid="pack-builder">
      <h2>Custom Pack Builder</h2>
      <input className="field" value={pack.name} onChange={(event) => setPack({ ...pack, name: event.target.value })} />
      <input className="field" value={pack.blurb} onChange={(event) => setPack({ ...pack, blurb: event.target.value })} />
      <label className="small muted">Odd One Out pairs — word | decoy | category, one per line</label>
      <textarea
        className="field"
        value={pack.odd.map((pair) => `${pair.word} | ${pair.decoy} | ${pair.category}`).join('\n')}
        onChange={(event) =>
          setPack({
            ...pack,
            odd: event.target.value
              .split('\n')
              .map((line) => line.split('|').map((part) => part.trim()))
              .filter((parts) => parts[0])
              .map((parts) => ({ word: parts[0] ?? '', decoy: parts[1] || parts[0] || '', category: parts[2] || 'Custom' })),
          })
        }
      />
      <label className="small muted">Fake It prompts, one per line. Trivia: prompt :: answer</label>
      <textarea
        className="field"
        value={pack.fake.map((item) => (item.kind === 'trivia' ? `${item.prompt} :: ${item.answer ?? ''}` : item.prompt)).join('\n')}
        onChange={(event) =>
          setPack({
            ...pack,
            fake: event.target.value
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => {
                const [prompt, answer] = line.split('::').map((part) => part.trim());
                return answer ? { kind: 'trivia' as const, prompt: prompt ?? line, answer } : { kind: 'blank' as const, prompt: line };
              }),
          })
        }
      />
      <label className="small muted">Hot Seat prompts, one per line</label>
      <textarea
        className="field"
        value={pack.hot.join('\n')}
        onChange={(event) => setPack({ ...pack, hot: event.target.value.split('\n').map((line) => line.trim()).filter(Boolean) })}
      />
      <button className="btn" data-testid="save-pack" onClick={onSave}>
        Save Pack
      </button>
      <button
        className="btn secondary"
        data-testid="share-pack"
        onClick={() => {
          const code = encodePack(pack);
          setShare(code);
          void navigator.clipboard.writeText(sharePackUrl(pack));
        }}
      >
        Share Pack Code
      </button>
      {share ? <p className="small muted">{share}</p> : null}
      <p className="small muted">{familyFilter ? 'Family filter is on for live rooms.' : 'Family filter is off.'}</p>
      <button className="btn ghost" onClick={onBack}>
        Back
      </button>
    </section>
  );
}

function Modals({ kind, onClose }: { kind: 'pass' | 'guidelines'; onClose: () => void }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="card modal stack" onClick={(event) => event.stopPropagation()}>
        {kind === 'pass' ? (
          <>
            <div className="kicker">Host Pass</div>
            <h2>Honest pricing</h2>
            <p className="muted">Test Preview: All Packs & Twists Unlocked</p>
            <div className="card">
              <strong>Free Forever</strong>
              <p className="muted">Everyday Classics, Food & Drink, Sports & Football, Bar Night.</p>
            </div>
            <div className="card">
              <strong>$3.99 7-Day Weekend Pass</strong>
              <p className="muted">One-Time, No Auto-Renew. Extra packs for a single weekend.</p>
            </div>
            <div className="card">
              <strong>$19.99/yr Host Pass</strong>
              <p className="muted">2000s Nostalgia, After Dark 18+, and every twist.</p>
            </div>
          </>
        ) : (
          <>
            <div className="kicker">Community Guidelines</div>
            <h2>Keep the room fun</h2>
            <p>No harassment, hate, or sexual content involving minors. Hosts can kick players. Family-Friendly Filter sanitizes custom text. Report issues to the host or leave the room.</p>
            <p className="muted">Apple Guideline 1.2: user-generated nicknames, clues, and custom packs are filtered when the family toggle is on, and hosts can remove players instantly.</p>
          </>
        )}
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
