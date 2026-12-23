import type { Pack } from './types';

const KEY = 'roomdrop.v1';

export interface PersistShape {
  customPacks: Pack[];
  muted: boolean;
  familyFilter: boolean;
  lastName: string;
  lastAvatar: string;
}

const DEFAULTS: PersistShape = {
  customPacks: [],
  muted: false,
  familyFilter: true,
  lastName: '',
  lastAvatar: '🦊',
};

export function loadPersist(): PersistShape {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<PersistShape>;
    return {
      ...DEFAULTS,
      ...parsed,
      customPacks: Array.isArray(parsed.customPacks) ? parsed.customPacks : [],
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePersist(next: PersistShape): void {
  localStorage.setItem(KEY, JSON.stringify(next));
}

export function sessionKey(): string {
  return 'roomdrop.session';
}

export interface SessionShape {
  room: string;
  playerId: string;
  name: string;
  avatar: string;
  isHost: boolean;
}

export function loadSession(): SessionShape | null {
  try {
    const raw = sessionStorage.getItem(sessionKey());
    return raw ? (JSON.parse(raw) as SessionShape) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: SessionShape | null): void {
  if (!session) sessionStorage.removeItem(sessionKey());
  else sessionStorage.setItem(sessionKey(), JSON.stringify(session));
}
