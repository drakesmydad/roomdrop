export function normalizeAnswer(value: string): string {
  let text = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');
  if (text.endsWith('ies') && text.length > 4) text = `${text.slice(0, -3)}y`;
  else if (text.endsWith('ses') && text.length > 4) text = text.slice(0, -2);
  else if (text.endsWith('s') && !text.endsWith('ss') && text.length > 3) text = text.slice(0, -1);
  return text;
}

export function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) grid[i]![0] = i;
  for (let j = 0; j < cols; j += 1) grid[0]![j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i]![j] = Math.min(grid[i - 1]![j]! + 1, grid[i]![j - 1]! + 1, grid[i - 1]![j - 1]! + cost);
    }
  }
  return grid[a.length]![b.length]!;
}

export function fuzzyMatch(guess: string, answer: string): boolean {
  const a = normalizeAnswer(guess);
  const b = normalizeAnswer(answer);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return Math.min(a.length, b.length) >= 4;
  const dist = levenshtein(a, b);
  const limit = b.length <= 5 ? 1 : b.length <= 10 ? 2 : 3;
  return dist <= limit;
}

export function closeEnough(a: string, b: string): boolean {
  const left = normalizeAnswer(a);
  const right = normalizeAnswer(b);
  if (!left || !right) return false;
  if (left === right) return true;
  return levenshtein(left, right) <= 1;
}
