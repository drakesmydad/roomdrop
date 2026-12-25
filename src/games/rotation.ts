import { shuffle, type Rng } from '../rng';

export class TurnRotation {
  private queue: string[] = [];
  private cursor = 0;
  private lastPicked: string | null = null;

  next(playerIds: string[], rng: Rng): string {
    if (playerIds.length === 0) {
      throw new Error('Need at least one player to rotate turns');
    }

    this.enqueueNewcomers(playerIds, rng);

    for (let step = 0; step < playerIds.length + this.queue.length + 2; step += 1) {
      if (this.cursor >= this.queue.length) {
        this.reshuffle(playerIds, rng);
      }
      const candidate = this.queue[this.cursor];
      this.cursor += 1;
      if (candidate && playerIds.includes(candidate)) {
        this.lastPicked = candidate;
        return candidate;
      }
    }

    const fallback = playerIds[0]!;
    this.lastPicked = fallback;
    return fallback;
  }

  private enqueueNewcomers(playerIds: string[], rng: Rng): void {
    if (this.queue.length === 0) return;
    const known = new Set(this.queue);
    const newcomers = playerIds.filter((id) => !known.has(id));
    if (newcomers.length === 0) return;
    const served = this.queue.slice(0, this.cursor);
    const remaining = this.queue.slice(this.cursor);
    this.queue = [...served, ...remaining, ...shuffle(newcomers, rng)];
  }

  private reshuffle(playerIds: string[], rng: Rng): void {
    const next = shuffle(playerIds, rng);
    if (next.length >= 2 && this.lastPicked && next[0] === this.lastPicked) {
      const swapWith = 1 + Math.floor(rng() * (next.length - 1));
      const first = next[0]!;
      next[0] = next[swapWith]!;
      next[swapWith] = first;
    }
    this.queue = next;
    this.cursor = 0;
  }
}
