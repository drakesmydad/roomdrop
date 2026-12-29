import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { haptic, setMuted, sfx } from './audio';
import { recapText } from './awards';
import { GAME_CATALOG, GAME_VIBES, gameInfo } from './games/catalog';
import { pickLie } from './games/fakeIt';
import { HOW_TO, loadSeenHowTo, markHowToSeen } from './howto';
import { PremiumPlay } from './ui/PremiumPlay';
import { Timer } from './ui/Timer';
import { VotePick, waitingNames } from './ui/VotePick';
import { bootstrapDiscord } from './net/discord';
import { joinUrl } from './net/transport';
import { AVATARS, allPacks, decodePack, emptyCustomPack, encodePack, sharePackUrl } from './packs';
import { session } from './session';
import { loadPersist, loadSession, savePersist } from './storage';
import type { GameId, Pack, Player, PublicRoom } from './types';

type Screen = 'home' | 'packs' | 'builder' | 'joining' | 'play';
type Sheet = 'menu' | 'games' | 'settings' | 'howto' | 'pass' | 'guidelines' | null;

const GAME_META = Object.fromEntries(GAME_CATALOG.map((game) => [game.id, { name: game.name, theme: game.theme }])) as Record<
  GameId,
  { name: string; theme: string }
>;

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
  const [sheet, setSheet] = useState<Sheet>(null);
  const [builder, setBuilder] = useState<Pack>(emptyCustomPack());
  const [importCode, setImportCode] = useState('');
  const [qr, setQr] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [hold, setHold] = useState(false);
  const [seenCard, setSeenCard] = useState(false);
  const [draft, setDraft] = useState('');
  const [discordNote, setDiscordNote] = useState('');
  const [seenHowTo, setSeenHowTo] = useState<Record<string, boolean>>(() => loadSeenHowTo());
  const [pendingStart, setPendingStart] = useState(false);
  const [guestHowTo, setGuestHowTo] = useState<GameId | null>(null);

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
    if (room) setCode(room.toUpperCase());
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
      if (info.inDiscord) setDiscordNote('Playing inside Discord');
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

  useEffect(() => {
    if (!room || session.isHost) return;
    if (room.phase === 'lobby' || room.phase === 'awards') return;
    const game = room.settings.game;
    if (!seenHowTo[game]) setGuestHowTo(game);
  }, [room?.phase, room?.settings.game, seenHowTo]);

  const packs = useMemo(() => allPacks(customPacks), [customPacks]);
  const displayName = name.trim() || 'You';

  function persistName() {
    savePersist({ customPacks, muted, familyFilter, lastName: name, lastAvatar: avatar });
  }

  async function startHost(demo = false) {
    persistName();
    await session.hostRoom(displayName, avatar, demo);
    setScreen('play');
  }

  async function startJoin() {
    persistName();
    setScreen('joining');
    await session.joinRoom(code, displayName === 'You' ? 'Guest' : displayName, avatar);
    if (session.room) setScreen('play');
  }

  function toggleMute() {
    setMutedState((value) => !value);
    sfx.tap();
  }

  function openHowTo(game: GameId, startAfter = false) {
    setPendingStart(startAfter);
    setSheet('howto');
    setGuestHowTo(game);
  }

  function finishHowTo() {
    const game = room?.settings.game ?? guestHowTo ?? 'odd';
    markHowToSeen(game);
    setSeenHowTo((prev) => ({ ...prev, [game]: true }));
    setSheet(null);
    setGuestHowTo(null);
    if (pendingStart) {
      setPendingStart(false);
      session.act({ type: 'startRound' });
    }
  }

  useEffect(() => {
    if (!session.isHost || !room) return;
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null;
      } catch {
        lock = null;
      }
    };
    void request();
    const onVis = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [room, session.isHost]);

  if (screen === 'joining' || (screen === 'play' && !room && !session.isHost)) {
    return (
      <div className={`app ${theme}`}>
        <header className="topbar spread">
          <div className="brand">
            ROOM<span>DROP</span>
          </div>
        </header>
        <section className="card stack center" data-testid={session.connecting ? 'join-connecting' : 'join-error'}>
          {session.connecting ? (
            <>
              <div className="spinner" aria-hidden="true" />
              <h2>Connecting to {code || session.joinCode}…</h2>
              <p className="muted">Hang on while we find the host.</p>
            </>
          ) : (
            <>
              <h2>Couldn’t join</h2>
              <p>{session.error || 'No room with that code.'}</p>
              <p className="muted">Ask the host to keep RoomDrop open with the screen on. Same Wi-Fi helps, but the host must stay on the lobby.</p>
              <button className="btn" data-testid="join-retry" onClick={() => void startJoin()}>
                Retry
              </button>
              <button
                className="btn ghost"
                data-testid="join-back"
                onClick={() => {
                  session.leave();
                  setScreen('home');
                }}
              >
                Back
              </button>
            </>
          )}
        </section>
      </div>
    );
  }

  if (screen === 'play' && room) {
    const showGuestHowTo = Boolean(guestHowTo && sheet !== 'howto' && !session.isHost);
    return (
      <div className={`app with-dock ${theme}`} data-tick={tick}>
        <PlayScreen
          room={room}
          you={you}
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
          qrOpen={qrOpen}
          setQrOpen={setQrOpen}
          error={session.error}
          muted={muted}
          onMute={toggleMute}
          onLeave={() => {
            session.leave();
            setScreen('home');
          }}
          onHowTo={() => openHowTo(room.settings.game, false)}
          onChangeGame={() => setSheet('games')}
          onSettings={() => setSheet('settings')}
          onStart={() => {
            const min = gameInfo(room.settings.game).minPlayers;
            if (room.players.length < min) {
              session.error = `Need at least ${min} players for ${gameInfo(room.settings.game).name}. Add a bot!`;
              session.act({ type: 'addBot' });
              return;
            }
            if (!seenHowTo[room.settings.game]) openHowTo(room.settings.game, true);
            else session.act({ type: 'startRound' });
          }}
        />
        {sheet === 'games' ? (
          <GamePicker
            current={room.settings.game}
            isHost={session.isHost}
            onPick={(game) => {
              session.act({ type: 'setGame', game });
              setSheet(null);
            }}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet === 'settings' ? (
          <SettingsSheet
            room={room}
            packs={packs}
            isHost={session.isHost}
            onPass={() => setSheet('pass')}
            onGuidelines={() => setSheet('guidelines')}
            onCustom={() => {
              setSheet(null);
              setScreen('packs');
            }}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet === 'howto' || showGuestHowTo ? (
          <HowToCard game={guestHowTo ?? room.settings.game} onDone={finishHowTo} />
        ) : null}
        {sheet === 'pass' || sheet === 'guidelines' ? <Modals kind={sheet} onClose={() => setSheet(null)} /> : null}
      </div>
    );
  }

  return (
    <div className={`app ${theme}`}>
      <header className="topbar spread">
        <div className="brand">
          ROOM<span>DROP</span>
        </div>
        <button className="icon-btn" data-testid="home-menu" aria-label="Menu" onClick={() => setSheet(sheet === 'menu' ? null : 'menu')}>
          •••
        </button>
      </header>

      {sheet === 'menu' ? (
        <div className="card menu-pop stack" data-testid="home-menu-sheet">
          <button className="btn ghost" onClick={toggleMute}>
            {muted ? 'Unmute sounds' : 'Mute sounds'}
          </button>
          <button
            className="btn ghost"
            data-testid="home-packs"
            onClick={() => {
              setSheet(null);
              setScreen('packs');
            }}
          >
            Custom Packs
          </button>
          <button className="btn ghost" onClick={() => setSheet('pass')}>
            Host Pass
          </button>
          <button className="btn ghost" onClick={() => setSheet('guidelines')}>
            Guidelines
          </button>
        </div>
      ) : null}

      {screen === 'home' && (
        <>
          <section className="card hero stack" data-testid="home-screen">
            <div className="kicker">Group Party Games</div>
            <h1>RoomDrop</h1>
            <p className="muted">Scan a QR code. Play party games on your own phone.</p>
            {discordNote ? <div className="badge">{discordNote}</div> : null}
          </section>
          <section className="card stack">
            <input
              className="field"
              data-testid="nickname"
              placeholder="Your nickname"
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
          </section>
          <button className="btn xl" data-testid="home-host" disabled={session.connecting} onClick={() => void startHost(false)}>
            Host a Party
          </button>
          <section className="card stack">
            <div className="kicker">Join friends</div>
            <div className="grid-2">
              <input
                className="field"
                data-testid="join-code"
                placeholder="CODE"
                value={code}
                maxLength={4}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
              />
              <button className="btn secondary" data-testid="home-join" disabled={session.connecting || code.length < 4} onClick={() => void startJoin()}>
                Join
              </button>
            </div>
          </section>
          {session.error ? <div className="notice">{session.error}</div> : null}
          <button
            className="btn ghost"
            data-testid="home-demo"
            onClick={() => {
              persistName();
              void session.hostRoom(displayName, avatar, true).then(() => setScreen('play'));
            }}
          >
            Try Solo (Play with Bots)
          </button>
        </>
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
          onBack={() => setScreen(session.room ? 'play' : 'home')}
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

      {sheet === 'pass' || sheet === 'guidelines' ? <Modals kind={sheet} onClose={() => setSheet(null)} /> : null}
    </div>
  );
}

function PlayScreen(props: {
  room: PublicRoom;
  you: typeof session.you;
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
  qrOpen: boolean;
  setQrOpen: (value: boolean) => void;
  error: string | null;
  muted: boolean;
  onMute: () => void;
  onLeave: () => void;
  onHowTo: () => void;
  onChangeGame: () => void;
  onSettings: () => void;
  onStart: () => void;
}) {
  const { room, youId, isHost } = props;
  const game = GAME_META[room.settings.game];
  const step = stepFor(room);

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
          <button className="icon-btn" data-testid="how-to-play" aria-label="How to play" onClick={props.onHowTo}>
            ?
          </button>
          <button className="icon-btn" onClick={props.onMute}>
            {props.muted ? 'Muted' : 'Sound'}
          </button>
          <button className="icon-btn" onClick={props.onLeave}>
            Leave
          </button>
        </div>
      </header>

      {props.error ? <div className="notice">{props.error}</div> : null}
      {isHost && room.phase === 'lobby' ? (
        <div className="notice" data-testid="host-online">
          {session.hostOnline
            ? 'Keep this screen open so friends can join.'
            : 'Friends cannot join yet. Room service is offline — leave and host again.'}
        </div>
      ) : null}
      {step ? <div className="step-pill" data-testid="step-pill">{step}</div> : null}

      {room.phase === 'lobby' && (
        <Lobby
          room={room}
          isHost={isHost}
          qr={props.qr}
          qrOpen={props.qrOpen}
          setQrOpen={props.setQrOpen}
          onChangeGame={props.onChangeGame}
          onSettings={props.onSettings}
          onHowTo={props.onHowTo}
        />
      )}

      {(room.phase === 'play' || (room.phase === 'score' && room.play && !['odd', 'fake', 'hot'].includes(room.settings.game) && false)) && room.play ? (
        <PremiumPlay
          room={room}
          you={props.you}
          youId={youId}
          isHost={isHost}
          hold={props.hold}
          setHold={props.setHold}
          seenCard={props.seenCard}
          setSeenCard={props.setSeenCard}
        />
      ) : null}

      {room.phase === 'score' ? <ScorePhase room={room} isHost={isHost} extra="Round over" /> : null}

      {room.phase === 'odd-reveal' && (
        <section className="card stack">
          <h2>Your secret question</h2>
          <div className="banner">Hold to see your question. Release to hide it. Most people share one question. One player may have a twisted one.</div>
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
                <p className="muted">Answer this question. Don’t show anyone your screen.</p>
              </div>
            ) : (
              <div>
                <h2>Hold to see your question</h2>
                <p className="muted">Only you should see this.</p>
              </div>
            )}
          </div>
          <button className="btn" data-testid="card-ready" disabled={!props.seenCard} onClick={() => session.act({ type: 'readyReveal' })}>
            Got it — hide my question
          </button>
        </section>
      )}

      {room.phase === 'odd-clue' && room.odd && (
        <CluePhase
          room={room}
          youId={youId}
          card={props.card}
          hold={props.hold}
          setHold={props.setHold}
          draft={props.draft}
          setDraft={props.setDraft}
        />
      )}

      {room.phase === 'odd-vote' && room.odd && (
        <VotePlayers
          title="Who got the twisted question?"
          hint="Read the real question and every answer, then vote."
          room={room}
          youId={youId}
          voted={Boolean(room.odd?.votes[youId])}
          onVote={(id) => session.act({ type: 'submitVote', targetId: id })}
          realQuestion={room.odd.realQuestion}
          answers={room.odd.clues}
          card={props.card}
          hold={props.hold}
          setHold={props.setHold}
        />
      )}

      {room.phase === 'odd-reveal-imposter' && room.odd && (
        <section className="card stack" data-testid="odd-reveal">
          <div className="banner">Here’s who had the twisted question — and what the real question was.</div>
          {room.odd.noImposter ? (
            <h2>Plot twist: nobody was faking it. Everyone had the same question.</h2>
          ) : (
            <h2>
              The faker:{' '}
              {room.players
                .filter((player) => room.odd?.revealedImposterIds?.includes(player.id))
                .map((player) => player.name)
                .join(' & ')}
            </h2>
          )}
          <p>Real question: {room.odd.realQuestion}</p>
          {room.odd.imposterQuestion && !room.odd.noImposter ? <p>Twisted question: {room.odd.imposterQuestion}</p> : null}
          {room.odd.tally?.tie ? <p className="muted">The vote tied, so nobody was voted out.</p> : null}
          {isHost ? (
            <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
              Continue
            </button>
          ) : (
            <p className="muted">Waiting for the host…</p>
          )}
        </section>
      )}

      {room.phase === 'odd-score' && room.odd && (
        <ScorePhase room={room} deltas={room.odd.scoreDeltas} isHost={isHost} extra="Round over" />
      )}

      {room.phase === 'fake-write' && room.fake && (
        <section className="card stack">
          <FakeQuestion room={room} />
          {room.fake.timerEndsAt ? <Timer endsAt={room.fake.timerEndsAt} /> : null}
          <div className="banner">Write a fake answer that could fool your friends.</div>
          {room.fake.submittedIds.includes(youId) ? (
            <p className="muted">
              Answer locked.{' '}
              {waitingNames(room.players, room.fake.submittedIds, youId).length
                ? `Waiting on: ${waitingNames(room.players, room.fake.submittedIds, youId).join(', ')}`
                : 'Waiting for everyone else…'}
            </p>
          ) : (
            <>
              <textarea className="field" data-testid="fake-input" value={props.draft} onChange={(event) => props.setDraft(event.target.value)} placeholder="Your fake answer" />
              <button
                className="btn secondary"
                data-testid="give-lie"
                onClick={() => props.setDraft(pickLie(room.fake!.prompt, [props.draft], Math.random))}
              >
                Need an idea? Fill a lie
              </button>
              <button className="btn" data-testid="fake-submit" onClick={() => session.act({ type: 'submitFake', text: props.draft })}>
                Submit my answer
              </button>
            </>
          )}
        </section>
      )}

      {room.phase === 'fake-vote' && room.fake?.answers && (
        <section className="card stack">
          <FakeQuestion room={room} />
          {room.fake.timerEndsAt ? <Timer endsAt={room.fake.timerEndsAt} /> : null}
          <h2>{room.fake.prompt.kind === 'trivia' ? 'Which answer is the real one?' : 'Which answer is the funniest?'}</h2>
          <div className="banner">
            {room.fake.prompt.kind === 'trivia'
              ? 'Tap the true answer, then submit. You cannot vote for your own lie.'
              : 'Tap the funniest lie, then submit. You cannot vote for yourself.'}
          </div>
          <VotePick
            locked={Boolean(room.fake.votes[youId])}
            waitingOn={waitingNames(room.players, room.fake.votedIds, youId)}
            onSubmit={(answerId) => session.act({ type: 'submitFakeVote', answerId })}
            options={room.fake.answers.map((answer) => ({
              id: answer.id,
              label: answer.text,
              disabled: answer.authorId === youId,
              note: answer.authorId === youId ? '(your answer)' : undefined,
              testId: 'fake-answer',
            }))}
          />
        </section>
      )}

      {(room.phase === 'fake-reveal' || room.phase === 'fake-score') && room.fake && (
        <section className="card stack" data-testid="fake-reveal">
          <FakeQuestion room={room} />
          <div className="banner">See who fooled whom. Lies earn points when friends fall for them.</div>
          {room.fake.answers?.map((answer) => {
            const author = room.players.find((player) => player.id === answer.authorId);
            const votes = Object.values(room.fake?.votes ?? {}).filter((id) => id === answer.id).length;
            const foolPts = votes * 100;
            return (
              <div key={answer.id} className="reveal-row">
                <div className="spread">
                  <strong>{answer.isTruth ? 'The real answer' : `${author?.avatar ?? ''} ${author?.name ?? 'Unknown'}`}</strong>
                  <span className="muted">{votes === 1 ? '1 vote' : `${votes} votes`}</span>
                </div>
                <div>{answer.text}</div>
                <div className="row">
                  {answer.isTruth ? <span className="badge truth">TRUTH</span> : null}
                  {!answer.isTruth && votes > 0 ? (
                    <span className="badge fool">
                      FOOLED {votes} {votes === 1 ? 'FRIEND' : 'FRIENDS'} (+{foolPts} pts)
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
          {room.phase === 'fake-reveal' && isHost ? (
            <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
              See scores
            </button>
          ) : null}
          {room.phase === 'fake-score' ? (
            <ScorePhase
              room={room}
              deltas={room.fake.scoreDeltas}
              isHost={isHost}
              extra={`Round ${room.fake.round ?? room.round} of ${room.fake.maxRounds ?? room.players.length}`}
              continueLabel={
                room.fake.maxRounds && (room.fake.round ?? 1) < room.fake.maxRounds ? 'Next round' : 'Back to lobby'
              }
            />
          ) : null}
        </section>
      )}

      {room.phase === 'hot-vote' && room.hot && (
        <VotePlayers
          title={room.hot.prompt}
          seatLabel={hotSeatLabel(room)}
          hint="Secretly tap the friend who fits this prompt best. You cannot vote for yourself."
          room={room}
          youId={youId}
          voted={Boolean(room.hot.votes[youId])}
          onVote={(id) => session.act({ type: 'submitHotVote', targetId: id })}
        />
      )}

      {room.phase === 'hot-reveal' && room.hot && (
        <section className="card stack" data-testid="hot-reveal">
          {hotSeatLabel(room) ? <div className="kicker" data-testid="hot-seat-label">{hotSeatLabel(room)}</div> : null}
          <h2>
            {room.players.find((player) => player.id === room.hot?.winnerId)?.avatar}{' '}
            {room.players.find((player) => player.id === room.hot?.winnerId)?.name} is in the Hot Seat
          </h2>
          <div className="banner">Guess ONE person who voted for you to earn +150 bonus pts. Voters stay hidden until then.</div>
          {room.players.map((player) => (
            <div key={player.id} className="score-row">
              <span>
                {player.avatar} {player.name}
              </span>
              <strong>
                {room.hot?.tally?.counts[player.id] ?? 0} votes · {room.hot?.tally?.percentages[player.id] ?? 0}%
              </strong>
            </div>
          ))}
          {isHost ? (
            <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
              Start the bonus guess
            </button>
          ) : (
            <p className="muted">Waiting for the host…</p>
          )}
        </section>
      )}

      {room.phase === 'hot-guess' && room.hot && (
        <section className="card stack">
          {hotSeatLabel(room) ? <div className="kicker" data-testid="hot-seat-label">{hotSeatLabel(room)}</div> : null}
          <h2>Who voted for you?</h2>
          <div className="banner">Guess ONE person who voted for you to earn +150 bonus pts.</div>
          {room.hot.winnerId === youId ? (
            <VotePick
              locked={Boolean(room.hot.guessId)}
              waitingOn={[]}
              submitLabel="Submit guess"
              onSubmit={(targetId) => session.act({ type: 'submitHotGuess', targetId })}
              options={room.players.map((player) => ({
                id: player.id,
                label: (
                  <>
                    <span>{player.avatar}</span> <strong>{player.name}</strong>
                  </>
                ),
                disabled: player.id === youId,
                note: player.id === youId ? '(you)' : undefined,
                testId: 'hot-guess',
              }))}
            />
          ) : (
            <p className="muted">The Hot Seat winner is guessing…</p>
          )}
        </section>
      )}

      {room.phase === 'hot-score' && room.hot && (
        <section className="card stack">
          {hotSeatLabel(room) ? <div className="kicker" data-testid="hot-seat-label">{hotSeatLabel(room)}</div> : null}
          <h2>{room.hot.guessCorrect ? 'They guessed a voter!' : 'Now the voters are revealed'}</h2>
          {room.hot.question === room.hot.questionsPerSeat && room.hot.recap ? (
            <div className="stack" data-testid="hot-seat-recap">
              <div className="kicker">Seat recap</div>
              {room.hot.recap.map((row) => (
                <p key={row.prompt} className="small">
                  {row.prompt} · {row.winnerName}
                  {row.guessCorrect ? ' · guessed a voter' : ''}
                </p>
              ))}
            </div>
          ) : null}
          {room.players.map((player) => (
            <div key={player.id} className="score-row">
              <span>
                {player.avatar} {player.name} voted for {room.players.find((item) => item.id === room.hot?.votes[player.id])?.name}
              </span>
            </div>
          ))}
          <ScorePhase
            room={room}
            deltas={room.hot.scoreDeltas}
            isHost={isHost}
            extra={hotSeatLabel(room) ?? undefined}
            continueLabel={
              (room.hot.question ?? 1) < (room.hot.questionsPerSeat ?? 1) ||
              room.players.findIndex((player) => player.id === room.hot?.seatId) < room.players.length - 1
                ? 'Next question'
                : 'Back to lobby'
            }
          />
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
          <button className="btn" data-testid="copy-recap" onClick={() => void navigator.clipboard.writeText(recapText(room.awards!, room.code))}>
            Copy Recap
          </button>
          {isHost ? (
            <button className="btn secondary" onClick={() => session.act({ type: 'backToLobby' })}>
              Back to lobby
            </button>
          ) : null}
        </section>
      )}

      {room.phase === 'lobby' ? (
        <div className="dock">
          {isHost ? (
            <button
              className="btn xl"
              data-testid="start-round"
              disabled={room.players.length < gameInfo(room.settings.game).minPlayers}
              onClick={props.onStart}
            >
              Start Game
            </button>
          ) : (
            <div className="banner center">Waiting for the host to start the game…</div>
          )}
        </div>
      ) : null}
    </>
  );
}

function Lobby({
  room,
  isHost,
  qr,
  qrOpen,
  setQrOpen,
  onChangeGame,
  onSettings,
  onHowTo,
}: {
  room: PublicRoom;
  isHost: boolean;
  qr: string;
  qrOpen: boolean;
  setQrOpen: (value: boolean) => void;
  onChangeGame: () => void;
  onSettings: () => void;
  onHowTo: () => void;
}) {
  const link = joinUrl(room.code);
  const game = HOW_TO[room.settings.game];
  return (
    <>
      <section className="card stack" data-testid="lobby-clean">
        <div className="invite">
          {qr ? (
            <button className="qr-mini" onClick={() => setQrOpen(!qrOpen)} aria-label="Show bigger QR code">
              <img data-testid="qr-code" src={qr} alt={`QR code to join room ${room.code}`} />
            </button>
          ) : null}
          <div>
            <div className="kicker">Room code</div>
            <div className="code" data-testid="room-code">
              {room.code}
            </div>
            <p className="small muted">Friends scan the QR or type this code.</p>
          </div>
        </div>
        {qrOpen && qr ? (
          <div className="qr-wrap">
            <img src={qr} alt="" />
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
          <span className="muted">{room.players.length} in room</span>
        </div>
        <div className="chips">
          {room.players.map((player) => (
            <PlayerChip key={player.id} player={player} canKick={isHost && !player.isHost} />
          ))}
          {isHost ? (
            <button className="player-chip" data-testid="add-bot" onClick={() => session.act({ type: 'addBot' })}>
              + Add Bot
            </button>
          ) : null}
        </div>
      </section>

      <section className="card stack game-hero">
        <div className="kicker">Tonight’s game</div>
        <h2>{game.title}</h2>
        <p className="muted">{game.pitch}</p>
        {isHost ? (
          <div className="lobby-actions">
            <button className="btn secondary" data-testid="change-game" onClick={onChangeGame}>
              Change Game
            </button>
            <button className="btn secondary" data-testid="settings-packs" onClick={onSettings}>
              Settings
            </button>
            <button className="btn secondary span-2" data-testid="lobby-howto" onClick={onHowTo}>
              How to Play
            </button>
          </div>
        ) : (
          <button className="btn secondary" data-testid="lobby-howto" onClick={onHowTo}>
            How to Play
          </button>
        )}
        {isHost && room.players.length < gameInfo(room.settings.game).minPlayers ? (
          <div className="banner stack" data-testid="need-players">
            <span>
              Need {gameInfo(room.settings.game).minPlayers} players for {gameInfo(room.settings.game).name}.
            </span>
            <button className="btn secondary" data-testid="add-bot-start" onClick={() => session.act({ type: 'addBot' })}>
              + Add Bot
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}

function PlayerChip({ player, canKick }: { player: Player; canKick: boolean }) {
  return (
    <div className="player-chip">
      <span>
        {player.avatar} {player.name}
      </span>
      {player.isHost ? <span className="badge host">HOST</span> : null}
      {player.isBot ? <span className="badge">BOT</span> : null}
      {canKick ? (
        <button className="kick" data-testid="kick" onClick={() => session.act({ type: 'kick', playerId: player.id })} aria-label={`Kick ${player.name}`}>
          ×
        </button>
      ) : null}
    </div>
  );
}

function HoldQuestion({
  card,
  hold,
  setHold,
}: {
  card?: { display: string; category: string };
  hold: boolean;
  setHold: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={`hold-word ${hold ? 'open' : ''}`}
      data-testid="hold-word"
      onPointerDown={(event) => {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          /* capture is optional */
        }
        setHold(true);
      }}
      onPointerUp={() => setHold(false)}
      onPointerCancel={() => setHold(false)}
    >
      {hold && card ? (
        <>
          <span className="kicker">{card.category}</span>
          <strong>{card.display}</strong>
        </>
      ) : (
        <span>Hold to see your question</span>
      )}
    </button>
  );
}

function AnswerList({ room, answers }: { room: PublicRoom; answers: Record<string, string> }) {
  return (
    <div className="stack" data-testid="odd-answers">
      {room.players.map((player) => (
        <div key={player.id} className="score-row" data-testid="odd-answer-row">
          <span>
            {player.avatar} {player.name}
          </span>
          <strong>{answers[player.id] ?? '—'}</strong>
        </div>
      ))}
    </div>
  );
}

function CluePhase({
  room,
  youId,
  card,
  hold,
  setHold,
  draft,
  setDraft,
}: {
  room: PublicRoom;
  youId: string;
  card?: { display: string; category: string; role: string; decoy: boolean };
  hold: boolean;
  setHold: (value: boolean) => void;
  draft: string;
  setDraft: (value: string) => void;
}) {
  const answered = Boolean(room.odd?.clues[youId]);
  const count = Object.keys(room.odd?.clues ?? {}).length;
  return (
    <section className="card stack">
      <h2>Answer your question</h2>
      <div className="banner">Type a short answer. Answers stay hidden until everyone is done.</div>
      <HoldQuestion card={card} hold={hold} setHold={setHold} />
      <p className="muted">
        {count} of {room.players.length} answered
      </p>
      {answered ? (
        <p className="muted">Answer locked. Waiting for everyone else…</p>
      ) : (
        <>
          <input className="field" data-testid="clue-input" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Short answer" />
          <button className="btn" data-testid="clue-submit" onClick={() => session.act({ type: 'submitClue', text: draft })}>
            Send answer
          </button>
        </>
      )}
    </section>
  );
}

function hotSeatLabel(room: PublicRoom): string | null {
  const hot = room.hot;
  if (!hot?.seatId || !hot.question || !hot.questionsPerSeat) return null;
  const name = room.players.find((player) => player.id === hot.seatId)?.name ?? 'Someone';
  return `Question ${hot.question} of ${hot.questionsPerSeat} · ${name} in the hot seat`;
}

function VotePlayers({
  title,
  hint,
  room,
  youId,
  voted,
  onVote,
  seatLabel,
  realQuestion,
  answers,
  card,
  hold,
  setHold,
}: {
  title: string;
  hint: string;
  room: PublicRoom;
  youId: string;
  voted: boolean;
  onVote: (id: string) => void;
  seatLabel?: string | null;
  realQuestion?: string;
  answers?: Record<string, string>;
  card?: { display: string; category: string };
  hold?: boolean;
  setHold?: (value: boolean) => void;
}) {
  return (
    <section className="card stack">
      {seatLabel ? <div className="kicker" data-testid="hot-seat-label">{seatLabel}</div> : null}
      <h2>{title}</h2>
      <div className="banner">{hint}</div>
      {realQuestion ? (
        <div className="rank-card real" data-testid="odd-real-question">
          <div className="kicker">Real question</div>
          <h3>{realQuestion}</h3>
        </div>
      ) : null}
      {answers ? <AnswerList room={room} answers={answers} /> : null}
      {card && setHold ? <HoldQuestion card={card} hold={Boolean(hold)} setHold={setHold} /> : null}
      <VotePick
        locked={voted}
        waitingOn={waitingNames(
          room.players,
          room.odd?.votedIds ?? room.hot?.votedIds ?? [],
          youId,
        )}
        onSubmit={onVote}
        options={room.players.map((player) => ({
          id: player.id,
          label: (
            <>
              <span>{player.avatar}</span> <strong>{player.name}</strong>
            </>
          ),
          disabled: player.id === youId,
          note: player.id === youId ? '(you)' : undefined,
          testId: 'vote-player',
        }))}
      />
    </section>
  );
}

function FakeQuestion({ room }: { room: PublicRoom }) {
  const fake = room.fake;
  if (!fake) return null;
  const featured = room.players.find((player) => player.id === fake.featuredId);
  return (
    <div className="rank-card real" data-testid="fake-question">
      <div className="kicker">
        {fake.prompt.kind === 'trivia' ? 'Weird but true' : 'Finish the sentence'}
        {fake.round && fake.maxRounds ? ` · Round ${fake.round} of ${fake.maxRounds}` : ''}
        {featured ? ` · ${featured.name}'s question` : ''}
      </div>
      <h2>{fake.prompt.prompt}</h2>
    </div>
  );
}

function ScorePhase({
  room,
  deltas,
  isHost,
  extra,
  continueLabel,
}: {
  room: PublicRoom;
  deltas?: Record<string, number>;
  isHost: boolean;
  extra?: string;
  continueLabel?: string;
}) {
  return (
    <section className="card stack" data-testid="scoreboard">
      <div className="kicker">Scores</div>
      <h2>{extra ?? `Round ${room.round}`}</h2>
      {room.players
        .slice()
        .sort((a, b) => (room.scores[b.id] ?? 0) - (room.scores[a.id] ?? 0))
        .map((player) => (
          <div key={player.id} className="score-row">
            <span>
              {player.avatar} {player.name}
            </span>
            <strong>
              {room.scores[player.id] ?? 0} <span className="muted">{deltas?.[player.id] ? `+${deltas[player.id]}` : ''}</span>
            </strong>
          </div>
        ))}
      {isHost ? (
        <div className="stack">
          <button className="btn" data-testid="continue" onClick={() => session.act({ type: 'continue' })}>
            {continueLabel ?? 'Back to lobby'}
          </button>
          <button className="btn ghost" data-testid="end-night" onClick={() => session.act({ type: 'endNight' })}>
            End night and show awards
          </button>
        </div>
      ) : (
        <p className="muted">Waiting for the host…</p>
      )}
    </section>
  );
}

function HowToCard({ game, onDone }: { game: GameId; onDone: () => void }) {
  const info = HOW_TO[game];
  return (
    <div className="modal-back">
      <div className="card modal stack" data-testid="how-to-card">
        <div className="kicker">How to Play</div>
        <h2>{info.title}</h2>
        <p className="muted">{info.pitch}</p>
        {info.steps.map((step, index) => (
          <div key={step} className="how-step">
            <div className="how-num">{index + 1}</div>
            <p>{step}</p>
          </div>
        ))}
        <button className="btn" data-testid="howto-gotit" onClick={onDone}>
          Got it — Let’s Play
        </button>
      </div>
    </div>
  );
}

function GamePicker({
  current,
  isHost,
  onPick,
  onClose,
}: {
  current: GameId;
  isHost: boolean;
  onPick: (game: GameId) => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="card modal stack" data-testid="game-picker" onClick={(event) => event.stopPropagation()}>
        <h2>Pick a game</h2>
        {GAME_VIBES.map((vibe) => (
          <div key={vibe} className="stack">
            <div className="kicker">{vibe}</div>
            {GAME_CATALOG.filter((game) => game.vibe === vibe).map((game) => (
              <button key={game.id} className={`game-card ${current === game.id ? 'on' : ''}`} data-testid={`game-${game.id}`} disabled={!isHost} onClick={() => onPick(game.id)}>
                <div className="spread">
                  <strong>
                    {game.icon} {game.name}
                  </strong>
                  <span className={`badge ${game.tier === 'host' ? 'host' : ''}`}>{game.tier === 'host' ? 'HOST PASS' : 'FREE'}</span>
                </div>
                <p className="muted small">{game.pitch}</p>
                <p className="small muted">
                  {game.minPlayers}–{game.maxPlayers} players · {game.minutes}
                </p>
              </button>
            ))}
          </div>
        ))}
        <button className="btn ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function SettingsSheet({
  room,
  packs,
  isHost,
  onPass,
  onGuidelines,
  onCustom,
  onClose,
}: {
  room: PublicRoom;
  packs: Pack[];
  isHost: boolean;
  onPass: () => void;
  onGuidelines: () => void;
  onCustom: () => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="card modal stack" data-testid="settings-sheet" onClick={(event) => event.stopPropagation()}>
        <h2>Settings & Packs</h2>
        <p className="muted">Choose the joke packs for this room. You can mix more than one.</p>
        {packs.map((pack) => {
          const on = room.settings.packIds.includes(pack.id);
          return (
            <button
              key={pack.id}
              className={`game-card ${on ? 'on' : ''}`}
              disabled={!isHost}
              onClick={() => {
                const next = on ? room.settings.packIds.filter((id) => id !== pack.id) : [...room.settings.packIds, pack.id];
                session.act({ type: 'setPacks', packIds: next });
              }}
            >
              <div className="spread">
                <strong>{pack.name}</strong>
                <span>
                  {pack.adult ? <span className="badge adult">18+</span> : null}{' '}
                  {pack.tier === 'host' ? <span className="badge host">Preview unlocked</span> : <span className="badge">Free</span>}
                </span>
              </div>
              <div className="small muted">{pack.blurb}</div>
            </button>
          );
        })}
        {room.settings.game === 'sketch' ? (
          <div className="stack">
            <p className="small">Sketch Chain draw timer</p>
            {[
              [15, '15 sec'],
              [60, '60 sec'],
              [75, '75 sec'],
              [90, '90 sec'],
            ].map(([seconds, label]) => (
              <button
                key={seconds}
                className={`btn ${room.settings.sketchDrawSec === seconds ? '' : 'secondary'}`}
                data-testid={`sketch-timer-${seconds}`}
                disabled={!isHost}
                onClick={() => session.act({ type: 'setSketchTimer', seconds: Number(seconds) })}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {room.settings.game === 'hot' ? (
          <div className="stack">
            <p className="small">Questions per hot seat</p>
            {[3, 5, 7].map((count) => (
              <button
                key={count}
                className={`btn ${room.settings.hotSeatQuestions === count ? '' : 'secondary'}`}
                data-testid={`hot-questions-${count}`}
                disabled={!isHost}
                onClick={() => session.act({ type: 'setHotSeatQuestions', count })}
              >
                {count} questions
              </button>
            ))}
          </div>
        ) : null}
        {room.settings.game === 'spy' ? (
          <div className="stack">
            <p className="small">Spy Hunt timer</p>
            {[
              [20, '20 sec'],
              [300, '5 min'],
              [360, '6 min'],
              [480, '8 min'],
              [600, '10 min'],
            ].map(([seconds, label]) => (
              <button
                key={seconds}
                className={`btn ${room.settings.spyTimerSec === seconds ? '' : 'secondary'}`}
                data-testid={`spy-timer-${seconds}`}
                disabled={!isHost}
                onClick={() => session.act({ type: 'setSpyTimer', seconds: Number(seconds) })}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {room.settings.game === 'odd' ? (
          <>
            <Toggle
              label="Double Imposter"
              hint="With 6 or more players, two people get the twisted question."
              on={room.settings.twists.doubleImposter}
              onClick={() => session.act({ type: 'setTwists', twists: { doubleImposter: !room.settings.twists.doubleImposter } })}
            />
            <Toggle
              label="Chaos Mode"
              hint="Sometimes nobody is faking it, and the whole room gets the same question."
              on={room.settings.twists.chaos}
              onClick={() => session.act({ type: 'setTwists', twists: { chaos: !room.settings.twists.chaos } })}
            />
          </>
        ) : null}
        <Toggle
          label="Family-Friendly Filter"
          hint="Cleans up swear words in nicknames, clues, and custom answers."
          on={room.settings.familyFilter}
          onClick={() => session.act({ type: 'setFilter', familyFilter: !room.settings.familyFilter })}
        />
        <button className="btn secondary" onClick={onCustom}>
          Custom Packs
        </button>
        {isHost ? (
          <button className="btn ghost" data-testid="end-night" onClick={() => session.act({ type: 'endNight' })}>
            End night and show awards
          </button>
        ) : null}
        <button className="btn ghost" onClick={onPass}>
          Host Pass
        </button>
        <button className="btn ghost" onClick={onGuidelines}>
          Community Guidelines
        </button>
        <button className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, hint, on, onClick }: { label: string; hint: string; on: boolean; onClick: () => void }) {
  return (
    <div className="toggle">
      <div>
        <strong>{label}</strong>
        <p className="small muted">{hint}</p>
      </div>
      <button className={`switch ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
        <i />
      </button>
    </div>
  );
}

function stepFor(room: PublicRoom): string | null {
  if (room.play?.step) return room.play.step;
  switch (room.phase) {
    case 'odd-reveal':
      return 'Step 1 of 4 · Secret Question';
    case 'odd-clue':
      return 'Step 2 of 4 · Answer';
    case 'odd-vote':
      return 'Step 3 of 4 · Vote';
    case 'odd-reveal-imposter':
    case 'odd-score':
      return 'Step 4 of 4 · Reveal';
    case 'fake-write':
      return 'Step 1 of 3 · Write a Lie';
    case 'fake-vote':
      return 'Step 2 of 3 · Vote';
    case 'fake-reveal':
    case 'fake-score':
      return 'Step 3 of 3 · Reveal';
    case 'hot-vote':
      return room.hot?.question && room.hot.questionsPerSeat
        ? `Question ${room.hot.question} of ${room.hot.questionsPerSeat} · Secret Vote`
        : 'Step 1 of 3 · Secret Vote';
    case 'hot-reveal':
    case 'hot-guess':
      return room.hot?.question && room.hot.questionsPerSeat
        ? `Question ${room.hot.question} of ${room.hot.questionsPerSeat} · Hot Seat`
        : 'Step 2 of 3 · Hot Seat';
    case 'hot-score':
      return room.hot?.question && room.hot.questionsPerSeat
        ? `Question ${room.hot.question} of ${room.hot.questionsPerSeat} · Reveal`
        : 'Step 3 of 3 · Reveal';
    default:
      return null;
  }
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
      <Toggle
        label="Family-Friendly Filter"
        hint="Cleans up swear words in custom packs and nicknames."
        on={props.familyFilter}
        onClick={() => props.setFamilyFilter(!props.familyFilter)}
      />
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
      <label className="small muted">Odd One Out pairs — real question | imposter question | category, one per line</label>
      <textarea
        className="field"
        data-testid="odd-pair-builder"
        value={pack.odd.map((pair) => `${pair.question} | ${pair.imposterQuestion} | ${pair.category}`).join('\n')}
        onChange={(event) =>
          setPack({
            ...pack,
            odd: event.target.value
              .split('\n')
              .map((line) => line.split('|').map((part) => part.trim()))
              .filter((parts) => parts[0])
              .map((parts) => ({
                question: parts[0] ?? '',
                imposterQuestion: parts[1] || parts[0] || '',
                category: parts[2] || 'Custom',
              })),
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
            <p>No harassment, hate, or sexual content involving minors. Hosts can kick players. Family-Friendly Filter sanitizes custom text.</p>
          </>
        )}
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
