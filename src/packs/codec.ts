import type { Pack, QuestionPair } from '../types';

function normalizeOddPair(pair: QuestionPair | { word?: string; decoy?: string; question?: string; imposterQuestion?: string; category?: string }): QuestionPair {
  return {
    question: pair.question || ('word' in pair ? pair.word : '') || 'Question',
    imposterQuestion: pair.imposterQuestion || ('decoy' in pair ? pair.decoy : '') || 'Imposter question',
    category: pair.category || 'Custom',
  };
}

const PREFIX = 'RD1.';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function encodePack(pack: Pack): string {
  const json = JSON.stringify({
    id: pack.id,
    name: pack.name,
    blurb: pack.blurb,
    adult: Boolean(pack.adult),
    odd: pack.odd,
    fake: pack.fake,
    hot: pack.hot,
  });
  const bytes = new TextEncoder().encode(json);
  return PREFIX + toBase64Url(bytes);
}

export function decodePack(code: string): Pack {
  const trimmed = code.trim();
  const raw = trimmed.startsWith(PREFIX) ? trimmed.slice(PREFIX.length) : trimmed;
  const json = new TextDecoder().decode(fromBase64Url(raw));
  const data = JSON.parse(json) as Partial<Pack>;
  if (!data.name || !Array.isArray(data.odd) || !Array.isArray(data.fake) || !Array.isArray(data.hot)) {
    throw new Error('That pack code is missing required fields');
  }
  return {
    id: data.id || `custom_${Date.now().toString(36)}`,
    name: String(data.name).slice(0, 32),
    blurb: String(data.blurb || 'Custom pack'),
    tier: 'free',
    adult: Boolean(data.adult),
    custom: true,
    odd: (data.odd as Array<QuestionPair & { word?: string; decoy?: string }>).map((pair) => normalizeOddPair(pair)),
    fake: data.fake,
    hot: data.hot,
  };
}

export function sharePackUrl(pack: Pack, origin = 'https://drakesmydad.github.io/roomdrop/'): string {
  const url = new URL(origin);
  url.searchParams.set('pack', encodePack(pack));
  return url.toString();
}
