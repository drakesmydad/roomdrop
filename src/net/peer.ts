import Peer, { type DataConnection } from 'peerjs';
import type { ClientMessage, HostMessage } from '../types';
import { roomPeerId, type Transport } from './transport';

function peerErrorMessage(err: unknown, code: string): string {
  const type = typeof err === 'object' && err && 'type' in err ? String((err as { type: string }).type) : '';
  const message = err instanceof Error ? err.message : String(err ?? '');
  if (type === 'peer-unavailable' || message.includes('Could not connect to peer')) {
    return `No room with that code (${code}). Check the code and ask the host to keep RoomDrop open.`;
  }
  if (type === 'unavailable-id') {
    return 'That room code is already in use. Host a new party.';
  }
  if (type === 'network' || type === 'server-error' || type === 'socket-error') {
    return 'Could not reach the room service. Check your connection and retry.';
  }
  return message || 'Could not join that room';
}

export class PeerHostTransport implements Transport {
  kind = 'peer' as const;
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private messageHandler: ((message: ClientMessage | HostMessage, from?: string) => void) | null = null;
  private closeHandler: (() => void) | null = null;

  constructor(private code: string) {}

  async connect(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const peer = new Peer(roomPeerId(this.code), { debug: 0 });
      this.peer = peer;
      const timer = window.setTimeout(() => reject(new Error('Room service timed out')), 12000);
      peer.on('open', () => {
        window.clearTimeout(timer);
        resolve();
      });
      peer.on('error', (err) => {
        window.clearTimeout(timer);
        reject(new Error(peerErrorMessage(err, this.code)));
      });
      peer.on('connection', (conn) => {
        this.connections.set(conn.peer, conn);
        conn.on('open', () => {
          this.connections.set(conn.peer, conn);
        });
        conn.on('data', (data) => {
          this.connections.set(conn.peer, conn);
          this.messageHandler?.(data as ClientMessage, conn.peer);
        });
        conn.on('close', () => {
          this.connections.delete(conn.peer);
          this.messageHandler?.({ type: 'ping' }, conn.peer);
        });
      });
      peer.on('disconnected', () => {
        if (!peer.destroyed) peer.reconnect();
      });
    });
  }

  send(): void {
    /* host uses sendTo */
  }

  sendTo(peerId: string, message: HostMessage): void {
    const conn = this.connections.get(peerId);
    if (!conn) return;
    const send = () => {
      try {
        conn.send(message);
      } catch {
        /* connection may still be opening */
      }
    };
    if (conn.open) send();
    else conn.on('open', send);
  }

  broadcast(message: HostMessage): void {
    for (const conn of this.connections.values()) {
      try {
        conn.send(message);
      } catch {
        /* ignore */
      }
    }
  }

  peers(): string[] {
    return [...this.connections.keys()];
  }

  onMessage(handler: (message: ClientMessage | HostMessage, from?: string) => void): void {
    this.messageHandler = handler;
  }

  onClose(handler: () => void): void {
    this.closeHandler = handler;
  }

  close(): void {
    for (const conn of this.connections.values()) conn.close();
    this.peer?.destroy();
    this.closeHandler?.();
  }
}

export class PeerGuestTransport implements Transport {
  kind = 'peer' as const;
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private messageHandler: ((message: ClientMessage | HostMessage, from?: string) => void) | null = null;
  private closeHandler: (() => void) | null = null;
  private closed = false;

  constructor(private code: string) {}

  async connect(): Promise<void> {
    this.closed = false;
    await new Promise<void>((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      const timer = window.setTimeout(() => finish(new Error(`Could not reach room ${this.code}. Ask the host to keep RoomDrop open.`)), 12000);
      peer.on('open', () => {
        const conn = peer.connect(roomPeerId(this.code), { reliable: true });
        this.conn = conn;
        conn.on('open', () => finish());
        conn.on('data', (data) => this.messageHandler?.(data as HostMessage));
        conn.on('close', () => {
          if (!this.closed) this.closeHandler?.();
        });
        conn.on('error', (err) => finish(new Error(peerErrorMessage(err, this.code))));
      });
      peer.on('error', (err) => finish(new Error(peerErrorMessage(err, this.code))));
    });
  }

  send(message: ClientMessage | HostMessage): void {
    this.conn?.send(message);
  }

  onMessage(handler: (message: ClientMessage | HostMessage, from?: string) => void): void {
    this.messageHandler = handler;
  }

  onClose(handler: () => void): void {
    this.closeHandler = handler;
  }

  close(): void {
    this.closed = true;
    this.conn?.close();
    this.peer?.destroy();
  }
}
