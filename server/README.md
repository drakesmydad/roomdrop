# RoomDrop room server

Minimal Cloudflare Workers + Durable Objects WebSocket relay for production / Discord Activities.

GitHub Pages does **not** need this. The web app defaults to PeerJS.

## Deploy

```bash
cd server
npm install
npx wrangler deploy
```

Point the client at the worker:

```bash
VITE_WS_URL=wss://roomdrop-rooms.<account>.workers.dev npm run build
```

The Durable Object accepts hibernatable WebSockets (`ctx.acceptWebSocket`) and fans messages out to the rest of the room. The host client remains the authoritative game-state controller, matching the PeerJS topology.

Clients send the text frame `ping` about every 20 seconds. The Durable Object answers `pong` with `setWebSocketAutoResponse`, so idle phones stay connected through hibernation without waking the object. A `ping` that still reaches `webSocketMessage` is answered directly and is not broadcast.
