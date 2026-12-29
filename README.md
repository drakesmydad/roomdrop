# RoomDrop: Group Party Games

Scan QR, Play on Your Phone.

Live: [https://drakesmydad.github.io/roomdrop/](https://drakesmydad.github.io/roomdrop/)

RoomDrop is a mobile-first pocket party box with three games in one lobby:

- **Odd One Out** — secret questions, twisted imposter prompts, bonus guess
- **Fake It** — trivia lies and fill-in-the-blank
- **Hot Seat** — secret Most Likely To votes

## Play

```bash
npm install
npm run dev
```

Host a room, or tap **Quick Demo (Solo + 3 Bots)** to play every phase on one phone.

Guests join with a 4-letter code or `?room=CODE`. GitHub Pages uses PeerJS WebRTC. Set `VITE_WS_URL` to point at the Cloudflare room server in `server/`.

## Scripts

- `npm test` — Vitest game-rule coverage
- `npm run build` — typecheck + production bundle (`base: './'`)
- `npx cap sync` — Capacitor iOS/Android after a native project is added

## Capacitor

`capacitor.config.ts` uses `appId: com.drakesmydad.roomdrop`, `appName: RoomDrop`, `webDir: dist`.
