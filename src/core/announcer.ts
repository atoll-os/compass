/**
 * When a screen reader says the direction: when another of the eight points is reached and held, not at
 * every degree.
 */
import { sector, turn } from './angles.ts';

/** Past the border between two points before the new one counts, so standing on it says nothing. */
const MARGIN = 5;
const HELD_MS = 800;
const PAUSE_MS = 2500;

export class Announcer {
  #said: number | null = null;
  #saidAt = -Infinity;
  #candidate: number | null = null;
  #since = 0;

  /**
   * `say` is true when the direction should be read out now. `again` is the time in ms after which to ask
   * again even without a new reading, or null.
   */
  next(now: number, heading: number): { say: boolean; again: number | null } {
    const point = sector(heading);
    if (this.#said !== null && Math.abs(turn(this.#said * 45, heading)) <= 22.5 + MARGIN) {
      this.#candidate = null;
      return { say: false, again: null };
    }
    if (this.#candidate !== point) {
      this.#candidate = point;
      this.#since = now;
    }
    const wait = Math.max(this.#since + HELD_MS, this.#saidAt + PAUSE_MS) - now;
    if (wait > 0) return { say: false, again: wait };
    this.#said = point;
    this.#saidAt = now;
    this.#candidate = null;
    return { say: true, again: null };
  }
}
