import { describe, expect, it } from '@gjsify/unit';

import { Steadiness } from '../../src/core/steadiness.ts';

/** Readings every 100 ms; whether the last one leaves the sensor unsteady. */
function unsteady(readings: number[]): boolean {
  const s = new Steadiness();
  readings.forEach((heading, i) => s.push(i * 100, ((heading % 360) + 360) % 360));
  return s.unsteady((readings.length - 1) * 100);
}
const of = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

export default async () => {
  await describe('steadiness', async () => {
    await it('is content with a still phone and its noise, over north too', async () => {
      expect(unsteady(of(100, (i) => (i % 3) * 4 - 4))).toBe(false);
    });
    await it('is content with a person who turns, even fast', async () => {
      expect(unsteady(of(60, (i) => i * 30))).toBe(false);
    });
    await it('is content with one look back and forth', async () => {
      expect(unsteady([...of(20, (i) => i * 5), ...of(20, (i) => 100 - i * 5)])).toBe(false);
    });
    await it('notices a needle that jumps', async () => {
      expect(unsteady(of(20, (i) => (i % 2 ? 60 : 0)))).toBe(true);
    });
    await it('notices one that swings', async () => {
      expect(unsteady(of(40, (i) => 180 + 40 * Math.sin(i)))).toBe(true);
    });
    await it('is content again some time after', async () => {
      const s = new Steadiness();
      for (let i = 0; i < 20; i++) s.push(i * 100, i % 2 ? 60 : 0);
      expect(s.unsteady(5000)).toBe(true);
      expect(s.unsteady(12000)).toBe(false);
    });
  });
};
