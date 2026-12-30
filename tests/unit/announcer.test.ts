import { describe, expect, it } from '@gjsify/unit';

import { Announcer } from '../../src/core/announcer.ts';

/** Feed readings every 100 ms and count what is said. */
function said(readings: number[], announcer = new Announcer()): number[] {
  return readings.filter((heading, i) => announcer.next(i * 100, heading).say);
}

export default async () => {
  await describe('announcer', async () => {
    await it('says the first direction once it is held', async () => {
      expect(said(Array(50).fill(10))).toStrictEqual([10]);
    });
    await it('is quiet about single degrees', async () => {
      expect(said(Array.from({ length: 200 }, (_, i) => (i % 40) - 20 + 360)).length).toBe(1);
    });
    await it('is quiet on the border of two points', async () => {
      const border = Array.from({ length: 200 }, (_, i) => (i % 2 ? 21 : 25));
      expect(said([...Array(20).fill(0), ...border]).length).toBe(1);
    });
    await it('says another point after a turn, and not those passed on the way', async () => {
      const turning = Array.from({ length: 10 }, (_, i) => i * 9);
      expect(said([...Array(40).fill(0), ...turning, ...Array(40).fill(90)])).toStrictEqual([0, 90]);
    });
    await it('asks to be asked again when no reading may follow', async () => {
      const a = new Announcer();
      const { say, again } = a.next(0, 90);
      expect(say).toBe(false);
      expect(a.next(again!, 90).say).toBe(true);
    });
  });
};
