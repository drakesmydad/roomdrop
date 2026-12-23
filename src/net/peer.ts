import Peer, { type DataConnection } from 'peerjs';
import type { ClientMessage, HostMessage } from '../types';
import { roomPeerId, type Transport } from './transport';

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
      const timer = window.setTimeout(() => reject(new Error('PeerJS timed out')), 12000);
      peer.on('open', () => {
        window.clearTimeout(timer);
        resolve();
      });
      peer.on('error', (err) => {
        window.clearTimeout(timer);
        reject(err);
      });
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          this.connections.set(conn.peer, conn);
        });
        conn.on('data', (data) => {
          this.messageHandler?.(data as ClientMessage, conn.peer);
        });
        conn.on('close', () => {
          this.connections.delete(conn.peer);
          this.messageHandler?.({ type: 'ping' }, conn.peer);
        });
      });
    });
  }

  send(): void {
    /* host uses sendTo */
  }

  sendTo(peerId: string, message: HostMessage): void {
    this.connections.get(peerId)?.send(message);
  }

  broadcast(message: HostMessage): void {
    for (const conn of this.connections.values()) conn.send(message);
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

  constructor(private code: string) {}

  async connect(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      const timer = window.setTimeout(() => reject(new Error('Could not reach the room')), 12000);
      peer.on('open', () => {
        const conn = peer.connect(roomPeerId(this.code), { reliable: true });
        this.conn = conn;
        conn.on('open', () => {
          window.clearTimeout(timer);
          resolve();
        });
        conn.on('data', (data) => this.messageHandler?.(data as HostMessage));
        conn.on('close', () => this.closeHandler?.());
        conn.on('error', (err) => {
          window.clearTimeout(timer);
          reject(err);
        });
      });
      peer.on('error', (err) => {
        window.clearTimeout(timer);
        reject(err);
      });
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
    this.conn?.close();
    this.peer?.destroy();
  }
}
