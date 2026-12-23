import type { ClientMessage, HostMessage } from '../types';
import type { Transport } from './transport';

export class WebSocketTransport implements Transport {
  kind = 'ws' as const;
  private socket: WebSocket | null = null;
  private messageHandler: ((message: ClientMessage | HostMessage, from?: string) => void) | null = null;
  private closeHandler: (() => void) | null = null;

  constructor(
    private url: string,
    private code: string,
    private role: 'host' | 'guest',
  ) {}

  async connect(): Promise<void> {
    const endpoint = new URL(this.url);
    endpoint.searchParams.set('room', this.code);
    endpoint.searchParams.set('role', this.role);
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(endpoint.toString());
      this.socket = socket;
      socket.addEventListener('open', () => resolve());
      socket.addEventListener('error', () => reject(new Error('WebSocket failed')));
      socket.addEventListener('message', (event) => {
        try {
          this.messageHandler?.(JSON.parse(String(event.data)) as HostMessage);
        } catch {
          /* ignore */
        }
      });
      socket.addEventListener('close', () => this.closeHandler?.());
    });
  }

  send(message: ClientMessage | HostMessage): void {
    this.socket?.send(JSON.stringify(message));
  }

  onMessage(handler: (message: ClientMessage | HostMessage, from?: string) => void): void {
    this.messageHandler = handler;
  }

  onClose(handler: () => void): void {
    this.closeHandler = handler;
  }

  close(): void {
    this.socket?.close();
  }
}
