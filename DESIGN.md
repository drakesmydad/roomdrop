# RoomDrop Design

RoomDrop is a pocket party box: one host phone opens a room, everyone else scans a QR code, and the group plays three games without downloads or accounts.

## Core loop

1. Host creates a 4-letter room and shares the QR / link.
2. Guests pick a nickname and avatar.
3. Host picks a game, packs, and twists, then starts a round.
4. Phones show private prompts, secret votes, and a scoreboard.
5. Host can switch games between rounds. End Night prints a screenshot-ready awards card.

Solo playtesting uses **+ Add Bot** or **Quick Demo (Solo + 3 Bots)**.

## Games

- **Odd One Out** — Hold-to-reveal roles, decoy words, optional double imposter and chaos rounds, clue phase, secret vote, last-chance steal.
- **Fake It** — Trivia and fill-in-the-blank lies, anonymous ballot, fool / truth scoring.
- **Hot Seat** — Secret most-likely votes, winner reveal, bonus guess, then voter exposure.

## Controls

Thumb-reach bottom actions, 44px+ targets, hold-to-reveal cards, mute + haptics, host kick, family filter.

## Pricing (preview)

- Free Forever: four starter packs.
- $3.99 7-Day Weekend Pass, one-time, no auto-renew.
- $19.99/yr Host Pass.
- This build is labeled **Test Preview: All Packs & Twists Unlocked**.

## Scope cuts

No accounts, no paid checkout, no dedicated TURN servers, no native IAP, no live moderation backend. GitHub Pages uses PeerJS. A Cloudflare Durable Object WebSocket server lives in `server/` for production / Discord later.
