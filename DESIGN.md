# RoomDrop Design

RoomDrop is a pocket party box: one host phone opens a room, everyone else scans a QR code, and the group plays without downloads or accounts.

## Core loop

1. Host creates a 4-letter room and shares the QR / link.
2. Guests pick a nickname and avatar.
3. Host picks a game, then starts a round.
4. Phones show private prompts, secret votes, and a scoreboard.
5. Host can switch games between rounds. End Night prints awards.

Solo playtesting uses **+ Add Bot** or **Try Solo (Play with Bots)**.

## Games

Free:
- **Odd One Out** — secret question, twisted imposter question, bonus guess.
- **Fake It** — trivia lies and fill-in-the-blank.
- **Hot Seat** — secret most-likely votes.

Host Pass / premium, unlocked in this test preview:
- **Spy Hunt** — secret location, spy, questions, vote or location steal.
- **Night Shift** — werewolves, seer, medic, day vote. Needs 5+ players.
- **Two Truths & a Lie** — write, spot the lie, score.
- **Category Blitz** — letter + 5 categories, unique answers score.
- **Emoji Decode** — emoji clue, race to guess.
- **Herd Mind** — match the majority answer.
- **Rank It** — guess the ranker’s secret order.
- **Dial It** — clue a hidden spectrum target.
- **Sketch Chain** — draw, guess, pass, vote funniest chain.
- **Guesstimate** — closest number wins; bets on the closest guess.

## Pricing (preview)

- Free Forever: the three original games and four starter packs.
- $3.99 7-Day Weekend Pass, one-time, no auto-renew.
- $19.99/yr Host Pass for the 10 premium games and extra packs.
- This build is labeled **Test Preview: All Packs & Twists Unlocked**.

## Scope cuts

No accounts, no paid checkout, no dedicated TURN servers, no native IAP, no live moderation backend. Sketch Chain uses a simple stroke canvas, not a full art studio. Night Shift is a short narrated loop, not a full social-deduction campaign. GitHub Pages uses PeerJS. A Cloudflare Durable Object WebSocket server lives in `server/` for production / Discord later.
