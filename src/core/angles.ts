/** Angles in degrees, clockwise from north, as the sensor service gives them. */

/** Into [0, 360). */
export function normalize(degrees: number): number {
  const d = degrees % 360;
  return d < 0 ? d + 360 : d + 0;
}

/** The short way from one direction to another, in [-180, 180). Positive is clockwise, to the right. */
export function turn(from: number, to: number): number {
  return normalize(to - from + 180) - 180;
}

/** Whole degrees for display: 359.6 is 0, not 360. */
export function wholeDegrees(degrees: number): number {
  return Math.round(normalize(degrees)) % 360;
}

/** Which of the eight points a direction belongs to: 0 is north, 1 north-east, … */
export function sector(degrees: number): number {
  return Math.round(normalize(degrees) / 45) % 8;
}

/**
 * The next value of a dial that closes the gap to `to` over time. Exponential, so it looks the same at
 * 60 and 120 Hz. `null` once it has arrived: then nothing more is drawn.
 */
export function ease(from: number, to: number, elapsedMs: number, tauMs = 100): number | null {
  const gap = turn(from, to);
  if (Math.abs(gap) < 0.05) return null;
  return normalize(from + gap * (1 - Math.exp(-Math.max(elapsedMs, 0) / tauMs)));
}

/** Degrees for display that do not flicker between two numbers: it changes when `value` is clearly past one. */
export function steadyDegrees(shown: number | null, value: number, margin = 0.7): number {
  if (shown === null || Math.abs(turn(shown, value)) > margin) return wholeDegrees(value);
  return shown;
}
