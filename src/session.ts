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
  private heartbeatTimer: number | null = null;
  private lastPongAt = 0;
  private sawPong = false;
  private guestStateAt = 0;
  private visBound = false;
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
      this.bindVisibility();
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
      this.bindVisibility();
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
    this.stopHeartbeat();
    if (this.welcomeTimer) window.clearTimeout(this.welcomeTimer);
    saveSession(null);
    this.emit();
  }

  private async openSocket(code: string): Promise<void> {
    this.socket?.close();
    const socket = new WebSocketTransport(roomServerUrl(), code);
    this.socket = socket;
    this.sawPong = false;
    this.lastPongAt = Date.now();
    socket.onMessage((message) => this.onWire(message));
    socket.onPong(() => {
      this.sawPong = true;
      this.lastPongAt = Date.now();
    });
    socket.onClose(() => this.handleDrop());
    await socket.connect();
    this.startHeartbeat();
  }

  private bindVisibility(): void {
    if (this.visBound) return;
    this.visBound = true;
    const wake = () => {
      if (document.visibilityState !== 'visible' || !this.joinCode) return;
      if (!this.socket?.open) this.handleDrop();
      else this.socket.ping();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (!this.joinCode) return;
      if (!this.socket?.open) {
        this.handleDrop();
        return;
      }
      this.socket.ping();
      if (this.sawPong && Date.now() - this.lastPongAt > 45000) this.handleDrop();
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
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

  private waitForWelcome(ms: number, fresh = false): Promise<void> {
    if (!fresh && this.room) return Promise.resolve();
    const since = this.guestStateAt;
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        const ready = fresh ? this.guestStateAt > since : Boolean(this.room);
        if (ready || Date.now() - started >= ms) {
          resolve();
          return;
        }
        this.sendHello();
        this.welcomeTimer = window.setTimeout(tick, 400);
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
    }, 250);
  }

  private async reconnect(): Promise<void> {
    let delay = 300;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (!this.joinCode) return;
      try {
        await this.openSocket(this.joinCode);
        if (this.isHost) {
          this.hostOnline = true;
          this.error = null;
          this.syncHost();
          return;
        }
        const before = this.guestStateAt;
        this.sendHello();
        await this.waitForWelcome(8000, true);
        if (!this.room || this.guestStateAt <= before) throw new Error('Host did not come back. Retry joining.');
        this.error = null;
        return;
      } catch {
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 4000);
      }
    }
    this.error = 'Could not reconnect. Keep this screen open and try again.';
    if (this.joinCode) window.setTimeout(() => this.handleDrop(), 1500);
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
    if (message.type === 'welcome' || message.type === 'state') this.guestStateAt = Date.now();
    this.error = this.error === 'Connection dropped. Reconnecting…' ? null : this.error;
    this.emit();
  }

  private publicForGuest(): PublicRoom {
    const snap = this.engine!.snapshot();
    if (snap.odd && snap.phase !== 'odd-reveal-imposter' && snap.phase !== 'odd-score') {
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
