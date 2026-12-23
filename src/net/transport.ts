import type { ClientMessage, HostMessage } from '../types';

export type TransportKind = 'peer' | 'ws' | 'local';

export interface Transport {
  kind: TransportKind;
  connect(): Promise<void>;
  send(message: ClientMessage | HostMessage): void;
  onMessage(handler: (message: ClientMessage | HostMessage, from?: string) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}

export function preferredTransport(): TransportKind {
  if (import.meta.env.VITE_WS_URL) return 'ws';
  return 'peer';
}

export function roomPeerId(code: string): string {
  return `roomdrop-${code.toUpperCase()}`;
}

export function joinUrl(code: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code.toUpperCase());
  url.searchParams.delete('pack');
  return url.toString();
}
