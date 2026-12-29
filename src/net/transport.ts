import type { ClientMessage, HostMessage } from '../types';

export const DEFAULT_WS_URL = 'wss://roomdrop-rooms.roomdrop-game.workers.dev';

export type TransportKind = 'peer' | 'ws' | 'local';

export interface WireMessage {
  from: string;
  to?: string;
  body: ClientMessage | HostMessage;
}

export interface Transport {
  kind: TransportKind;
  connect(): Promise<void>;
  send(message: WireMessage): void;
  onMessage(handler: (message: WireMessage) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}

export function roomServerUrl(): string {
  return import.meta.env.VITE_WS_URL || DEFAULT_WS_URL;
}

export function joinUrl(code: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code.toUpperCase());
  url.searchParams.delete('pack');
  return url.toString();
}

export function isForMe(message: WireMessage, myId: string, isHost: boolean): boolean {
  if (!message.to || message.to === '*') return true;
  if (message.to === 'host') return isHost;
  return message.to === myId;
}
