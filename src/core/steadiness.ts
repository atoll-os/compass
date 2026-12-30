/**
 * Tells when the sensor needs calibrating. The sensor service says nothing about accuracy, so this looks at the
 * readings: a needle that swings back and forth is disturbed. A person who turns, even fast, goes one way.
 */
import { turn } from './angles.ts';

const WINDOW_MS = 4000;
/** Swings smaller than this are ordinary noise. */
const SWING = 15;
const SWINGS = 4;
/** The hint stays this long after the last trouble, so it can be read. */
const HOLD_MS = 8000;

export class Steadiness {
  #last: number | null = null;
  /** The swing under way: its direction, and how far the needle has come back from its furthest point. */
  #way = 0;
  #back = 0;
  #reversals: number[] = [];
  #until = -Infinity;

  push(now: number, heading: number): void {
    const step = this.#last === null ? 0 : turn(this.#last, heading);
    this.#last = heading;
    // `back` is the distance from the furthest point of this swing, against its direction
    this.#back = Math.max(0, this.#back - step * (this.#way || Math.sign(step)));
    if (this.#way === 0) {
      this.#way = Math.sign(step);
      this.#back = 0;
    } else if (this.#back >= SWING) {
      this.#way = -this.#way;
      this.#back = 0;
      this.#reversals.push(now);
    }
    this.#reversals = this.#reversals.filter((t) => now - t <= WINDOW_MS);
    if (this.#reversals.length >= SWINGS) this.#until = now + HOLD_MS;
  }

  unsteady(now: number): boolean {
    return now < this.#until;
  }

  reset(): void {
    this.#last = null;
    this.#way = 0;
    this.#back = 0;
    this.#reversals = [];
    this.#until = -Infinity;
  }
}
