import { haptic, sfx } from './audio';
import { isForMe, roomServerUrl, type WireMessage } from './net/transport';
import { WebSocketTransport } from './net/websocket';
import { RoomEngine } from './room/engine';
import { makeRoomCode, uid } from './rng';
import { saveSession } from './storage';
import type { ClientMessage, HostMessage, Pack, Player, PrivateView, PublicRoom, RoomAction } from './types';

export type SessionListener = () => void;

export class GameSession {
  room: PublicRoom | null = null;
  you: PrivateView | null = null;
  error: string | null = null;
  connecting = false;
  joinCode = '';
  hostOnline = false;
  isHost = false;
  playerId = '';
  private reconnecting = false;
  private guestName = '';
  private guestAvatar = '🦊';
  private welcomeTimer: number | null = null;
  private engine: RoomEngine | null = null;
  private socket: WebSocketTransport | null = null;
  private listeners = new Set<SessionListener>();
  private botTimer: number | null = null;
  customPacks: Pack[] = [];

  subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  setCustomPacks(packs: Pack[]): void {
    this.customPacks = packs;
    this.engine?.setCustomPacks(packs);
  }

  async hostRoom(name: string, avatar: string, demo = false): Promise<void> {
    this.connecting = true;
    this.error = null;
    this.emit();
    const player: Player = {
      id: uid('p'),
      name,
      avatar,
      isHost: true,
      isBot: false,
      connected: true,
    };
    const code = makeRoomCode();
    this.engine = new RoomEngine({ code, host: player, customPacks: this.customPacks });
    this.isHost = true;
    this.playerId = player.id;
    this.joinCode = code;
    this.room = this.engine.snapshot();
    this.you = this.engine.privateView(player.id);
    saveSession({ room: code, playerId: player.id, name, avatar, isHost: true });

    if (demo) {
      this.engine.addBot();
      this.engine.addBot();
      this.engine.addBot();
      this.syncHost();
    }

    try {
      await this.openSocket(code);
      this.hostOnline = true;
    } catch (err) {
      this.hostOnline = false;
      this.error = demo ? null : err instanceof Error ? err.message : 'Friends cannot join until the room server is reachable.';
    }

    this.connecting = false;
    this.startBotLoop();
    sfx.join();
    haptic(18);
    this.emit();
  }

  async joinRoom(code: string, name: string, avatar: string, playerId?: string): Promise<void> {
    this.connecting = true;
    this.error = null;
    this.isHost = false;
    this.joinCode = code.toUpperCase();
    this.guestName = name;
    this.guestAvatar = avatar;
    this.playerId = playerId || this.playerId || uid('p');
    this.emit();
    try {
      await this.openSocket(this.joinCode);
      this.sendHello();
      saveSession({ room: this.joinCode, playerId: this.playerId, name, avatar, isHost: false });
      await this.waitForWelcome(12000);
      if (!this.room) {
        throw new Error(`No room with that code (${this.joinCode}). Ask the host to keep RoomDrop open and try again.`);
      }
      sfx.join();
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Could not join that room';
      this.room = null;
      this.socket?.close();
    }
    this.connecting = false;
    this.emit();
  }

  act(action: RoomAction): void {
    if (this.isHost && this.engine) {
      const error = this.engine.apply(this.playerId, action);
      if (error) this.error = error;
      else this.error = null;
      this.engine.tickBots();
      this.syncHost();
      sfx.tap();
      haptic(10);
      return;
    }
    this.send({ to: 'host', body: { type: 'action', action } });
    sfx.tap();
    haptic(10);
  }

  leave(): void {
    this.stopBotLoop();
    this.socket?.close();
    this.socket = null;
    this.engine = null;
    this.room = null;
    this.you = null;
    this.joinCode = '';
    this.hostOnline = false;
    this.connecting = false;
    this.reconnecting = false;
    if (this.welcomeTimer) window.clearTimeout(this.welcomeTimer);
    saveSession(null);
    this.emit();
  }

  private async openSocket(code: string): Promise<void> {
    this.socket?.close();
    const socket = new WebSocketTransport(roomServerUrl(), code);
    this.socket = socket;
    socket.onMessage((message) => this.onWire(message));
    socket.onClose(() => this.handleDrop());
    await socket.connect();
  }

  private send(partial: { to?: string; body: ClientMessage | HostMessage }): void {
    this.socket?.send({ from: this.playerId, to: partial.to, body: partial.body });
  }

  private sendHello(): void {
    this.send({
      to: 'host',
      body: { type: 'hello', player: { id: this.playerId, name: this.guestName, avatar: this.guestAvatar } },
    });
  }

  private waitForWelcome(ms: number): Promise<void> {
    if (this.room) return Promise.resolve();
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        if (this.room || Date.now() - started >= ms) {
          resolve();
          return;
        }
        this.sendHello();
        this.welcomeTimer = window.setTimeout(tick, 700);
      };
      tick();
    });
  }

  private handleDrop(): void {
    if (this.reconnecting || !this.joinCode) return;
    this.reconnecting = true;
    this.hostOnline = false;
    this.error = 'Connection dropped. Reconnecting…';
    this.emit();
    window.setTimeout(() => {
      void this.reconnect().finally(() => {
        this.reconnecting = false;
        this.emit();
      });
    }, 900);
  }

  private async reconnect(): Promise<void> {
    try {
      await this.openSocket(this.joinCode);
      if (this.isHost) {
        this.hostOnline = true;
        this.error = null;
        this.syncHost();
        return;
      }
      this.sendHello();
      await this.waitForWelcome(12000);
      if (!this.room) throw new Error('Host did not come back. Retry joining.');
      this.error = null;
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Could not reconnect';
    }
  }

  private startBotLoop(): void {
    this.stopBotLoop();
    this.botTimer = window.setInterval(() => {
      if (!this.engine) return;
      if (this.engine.tickBots()) this.syncHost();
    }, 700);
  }

  private stopBotLoop(): void {
    if (this.botTimer) window.clearInterval(this.botTimer);
    this.botTimer = null;
  }

  private onWire(message: WireMessage): void {
    if (!message?.body) return;
    if (!isForMe(message, this.playerId, this.isHost)) return;
    if (this.isHost) this.onHostMessage(message.body as ClientMessage, message.from);
    else this.onGuestMessage(message.body as HostMessage);
  }

  private onHostMessage(message: ClientMessage, from: string): void {
    if (!this.engine) return;
    if (message.type === 'hello' && message.player) {
      const error = this.engine.addPlayer({
        id: message.player.id,
        name: message.player.name,
        avatar: message.player.avatar,
        isHost: false,
        isBot: false,
        connected: true,
      });
      if (error) {
        this.send({ to: message.player.id, body: { type: 'error', error } });
        return;
      }
      this.send({
        to: message.player.id,
        body: {
          type: 'welcome',
          playerId: message.player.id,
          room: this.publicForGuest(),
          you: this.engine.privateView(message.player.id),
        },
      });
      this.syncHost();
      return;
    }
    if (message.type === 'action' && message.action) {
      const error = this.engine.apply(from, message.action);
      if (error) this.send({ to: from, body: { type: 'error', error } });
      this.engine.tickBots();
      this.syncHost();
    }
  }

  private onGuestMessage(message: HostMessage): void {
    if (message.type === 'kicked') {
      this.error = 'The host kicked you from the room.';
      this.leave();
      return;
    }
    if (message.type === 'error') {
      this.error = message.error ?? 'Something went wrong';
      this.emit();
      return;
    }
    if (message.room) this.room = message.room;
    if (message.you) this.you = message.you;
    if (message.playerId) this.playerId = message.playerId;
    this.emit();
  }

  private publicForGuest(): PublicRoom {
    const snap = this.engine!.snapshot();
    if (snap.odd && snap.phase !== 'odd-reveal-imposter' && snap.phase !== 'odd-guess' && snap.phase !== 'odd-score') {
      snap.odd = { ...snap.odd, imposterQuestion: undefined, revealedImposterIds: undefined, noImposter: undefined };
    }
    return snap;
  }

  private syncHost(): void {
    if (!this.engine) return;
    this.room = this.engine.snapshot();
    this.you = this.engine.privateView(this.playerId);
    for (const player of this.room.players) {
      if (player.id === this.playerId || player.isBot) continue;
      this.send({
        to: player.id,
        body: {
          type: 'state',
          room: this.publicForGuest(),
          you: this.engine.privateView(player.id),
        },
      });
    }
    this.emit();
  }
}

export const session = new GameSession();
