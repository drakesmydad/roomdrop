import type { Transport, WireMessage } from './transport';

export class WebSocketTransport implements Transport {
  kind = 'ws' as const;
  private socket: WebSocket | null = null;
  private messageHandler: ((message: WireMessage) => void) | null = null;
  private closeHandler: (() => void) | null = null;
  private closed = false;

  constructor(
    private url: string,
    private code: string,
  ) {}

  async connect(): Promise<void> {
    this.closed = false;
    const endpoint = new URL(this.url);
    endpoint.searchParams.set('room', this.code.toUpperCase());
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(endpoint.toString());
      this.socket = socket;
      const timer = window.setTimeout(() => {
        socket.close();
        reject(new Error('Room server timed out'));
      }, 12000);
      socket.addEventListener('open', () => {
        window.clearTimeout(timer);
        resolve();
      });
      socket.addEventListener('error', () => {
        window.clearTimeout(timer);
        reject(new Error('Could not reach the room server'));
      });
      socket.addEventListener('message', (event) => {
        try {
          this.messageHandler?.(JSON.parse(String(event.data)) as WireMessage);
        } catch {
          /* ignore bad frames */
        }
      });
      socket.addEventListener('close', () => {
        if (!this.closed) this.closeHandler?.();
      });
    });
  }

  send(message: WireMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  onMessage(handler: (message: WireMessage) => void): void {
    this.messageHandler = handler;
  }

  onClose(handler: () => void): void {
    this.closeHandler = handler;
  }

  close(): void {
    this.closed = true;
    this.socket?.close();
    this.socket = null;
  }
}
