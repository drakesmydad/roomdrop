import { haptic, sfx } from './audio';
import { PeerGuestTransport, PeerHostTransport } from './net/peer';
import { preferredTransport } from './net/transport';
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
  private hostPeer: PeerHostTransport | null = null;
  private guest: PeerGuestTransport | WebSocketTransport | null = null;
  private peerToPlayer = new Map<string, string>();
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
      if (preferredTransport() === 'ws' && import.meta.env.VITE_WS_URL) {
        /* production path reserved; PeerJS remains default on Pages */
      }
      this.hostPeer = new PeerHostTransport(code);
      this.hostPeer.onMessage((message, from) => this.onHostMessage(message as ClientMessage, from));
      await this.hostPeer.connect();
      this.hostOnline = true;
    } catch (err) {
      this.hostOnline = false;
      this.error = demo
        ? null
        : err instanceof Error
          ? err.message
          : 'Friends cannot join until the room is online. Retry hosting.';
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
      this.guest?.close();
      if (preferredTransport() === 'ws' && import.meta.env.VITE_WS_URL) {
        this.guest = new WebSocketTransport(import.meta.env.VITE_WS_URL, this.joinCode, 'guest');
      } else {
        this.guest = new PeerGuestTransport(this.joinCode);
      }
      this.guest.onMessage((message) => this.onGuestMessage(message as HostMessage));
      this.guest.onClose(() => this.handleGuestDrop());
      await this.guest.connect();
      this.guest.send({ type: 'hello', player: { id: this.playerId, name, avatar } });
      saveSession({ room: this.joinCode, playerId: this.playerId, name, avatar, isHost: false });
      await this.waitForWelcome(12000);
      if (!this.room) {
        throw new Error(`No room with that code (${this.joinCode}). Ask the host to keep RoomDrop open and try again.`);
      }
      sfx.join();
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Could not join that room';
      this.room = null;
      this.guest?.close();
    }
    this.connecting = false;
    this.emit();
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
        this.guest?.send({ type: 'hello', player: { id: this.playerId, name: this.guestName, avatar: this.guestAvatar } });
        this.welcomeTimer = window.setTimeout(tick, 700);
      };
      tick();
    });
  }

  private handleGuestDrop(): void {
    if (this.isHost || this.reconnecting || !this.joinCode) return;
    this.reconnecting = true;
    this.error = 'Connection dropped. Reconnecting…';
    this.emit();
    window.setTimeout(() => {
      void this.joinRoom(this.joinCode, this.guestName, this.guestAvatar, this.playerId).finally(() => {
        this.reconnecting = false;
        this.emit();
      });
    }, 900);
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
    this.guest?.send({ type: 'action', action });
    sfx.tap();
    haptic(10);
  }

  leave(): void {
    this.stopBotLoop();
    this.hostPeer?.close();
    this.guest?.close();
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

  private onHostMessage(message: ClientMessage, from?: string): void {
    if (!this.engine || !from) return;
    if (message.type === 'hello' && message.player) {
      const error = this.engine.addPlayer({
        id: message.player.id,
        name: message.player.name,
        avatar: message.player.avatar,
        isHost: false,
        isBot: false,
        connected: true,
      });
      this.peerToPlayer.set(from, message.player.id);
      if (error) {
        this.hostPeer?.sendTo(from, { type: 'error', error });
        return;
      }
      this.hostPeer?.sendTo(from, {
        type: 'welcome',
        playerId: message.player.id,
        room: this.publicForGuest(),
        you: this.engine.privateView(message.player.id),
      });
      this.syncHost();
      return;
    }
    if (message.type === 'action' && message.action) {
      const playerId = this.peerToPlayer.get(from);
      if (!playerId) return;
      const error = this.engine.apply(playerId, message.action);
      if (error) this.hostPeer?.sendTo(from, { type: 'error', error });
      this.engine.tickBots();
      this.syncHost();
    }
    if (message.type === 'ping') {
      const playerId = this.peerToPlayer.get(from);
      if (playerId) this.engine.markDisconnected(playerId);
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
      snap.odd = { ...snap.odd, secretWord: undefined, revealedImposterIds: undefined, noImposter: undefined };
    }
    return snap;
  }

  private syncHost(): void {
    if (!this.engine) return;
    this.room = this.engine.snapshot();
    this.you = this.engine.privateView(this.playerId);
    if (this.hostPeer) {
      for (const peerId of this.hostPeer.peers()) {
        const playerId = this.peerToPlayer.get(peerId);
        if (!playerId) continue;
        this.hostPeer.sendTo(peerId, {
          type: 'state',
          room: this.publicForGuest(),
          you: this.engine.privateView(playerId),
        });
      }
    }
    this.emit();
  }
}

export const session = new GameSession();
