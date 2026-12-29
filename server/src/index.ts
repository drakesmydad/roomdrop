export interface Env {
  ROOMS: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response('ok');
    }

    const room = (url.searchParams.get('room') || '').toUpperCase();
    if (!room) {
      return new Response('room query required', { status: 400 });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }

    const id = env.ROOMS.idFromName(room);
    return env.ROOMS.get(id).fetch(request);
  },
};

export class RoomDurableObject {
  private sockets = new Set<WebSocket>();

  constructor(private ctx: DurableObjectState) {
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.sockets.add(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const payload = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (payload === 'ping') {
      try {
        ws.send('pong');
      } catch {
        /* socket already gone */
      }
      return;
    }
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== ws) {
        try {
          socket.send(payload);
        } catch {
          /* hibernating sockets can drop */
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.sockets.delete(ws);
  }
}
