/**
 * How far the heading can be trusted, from the service's CompassAccuracy: 0 (unreliable) to 3 (high), null when the
 * service does not say. The sensor's own judgement goes back and forth while it learns, and what the window says must
 * not flicker with it.
 *
 * The first judgement counts at once: a wrong direction must not be seen even briefly. After that a worse one has to
 * hold for WORSE_MS: a passing car or a hand with a watch is over in less, and a sentence that goes sooner cannot be
 * read. A better one counts after BETTER_MS already, because somebody is waiting for it with the phone in the air.
 */
export type Trust = 'unknown' | 'none' | 'low' | 'good';

export const WORSE_MS = 2000;
export const BETTER_MS = 1000;

const LEVELS = ['none', 'low', 'good'] as const;

export class TrustFilter {
  /** Index into LEVELS, or null while the service says nothing. */
  #shown: number | null = null;
  #latest: number | null = null;
  /** Of the judgements since `#since`, all on one side of `#shown`, the one nearest to it: that much has held. */
  #held: number | null = null;
  #since = 0;

  get level(): Trust {
    return this.#shown === null ? 'unknown' : LEVELS[this.#shown]!;
  }

  /** The service's newest judgement. */
  push(now: number, accuracy: number | null): void {
    this.update(now);
    const next = accuracy === null || accuracy < 0 ? null : Math.min(Math.trunc(accuracy), 2);
    this.#latest = next;
    if (next === null || this.#shown === null || next === this.#shown) {
      this.#shown = next;
      this.#held = null;
    } else if (this.#held === null || this.#held < this.#shown !== next < this.#shown) {
      this.#held = next;
      this.#since = now;
    } else {
      this.#held = next < this.#shown ? Math.max(this.#held, next) : Math.min(this.#held, next);
    }
  }

  /** Let the time pass. Returns the ms after which to ask again even without a new judgement, or null. */
  update(now: number): number | null {
    if (this.#held === null || this.#shown === null) return null;
    const wait = this.#since + (this.#held < this.#shown ? WORSE_MS : BETTER_MS) - now;
    if (wait > 0) return wait;
    this.#shown = this.#held;
    this.#held = this.#latest === this.#shown ? null : this.#latest;
    this.#since = now;
    return this.update(now);
  }

  reset(): void {
    this.#shown = null;
    this.#latest = null;
    this.#held = null;
  }
}
