const BLOCKLIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'piss',
  'cunt',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'faggot',
  'retard',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function containsProfanity(text: string): boolean {
  const lower = text.toLowerCase();
  return BLOCKLIST.some((word) => new RegExp(`\\b${escapeRegExp(word)}\\b`, 'i').test(lower));
}

export function sanitizeText(text: string, enabled: boolean): string {
  if (!enabled) return text;
  let next = text;
  for (const word of BLOCKLIST) {
    const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, 'gi');
    next = next.replace(re, '*'.repeat(Math.max(3, word.length)));
  }
  return next;
}

export function cleanName(name: string, familyFilter: boolean): string {
  const trimmed = name.trim().slice(0, 16) || 'Player';
  return sanitizeText(trimmed, familyFilter);
}
