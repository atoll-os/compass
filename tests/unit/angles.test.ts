import { describe, expect, it } from '@gjsify/unit';

import { ease, normalize, sector, steadyDegrees, turn, wholeDegrees } from '../../src/core/angles.ts';
import { declinationText, longPoint, shortPoint, spokenHeading, wayToMark } from '../../src/core/words.ts';

export default async () => {
  await describe('angles', async () => {
    await it('normalizes into [0, 360)', async () => {
      expect(normalize(360)).toBe(0);
      expect(normalize(-90)).toBe(270);
      expect(normalize(725)).toBe(5);
    });
    await it('takes the short way over north', async () => {
      expect(turn(350, 10)).toBe(20);
      expect(turn(10, 350)).toBe(-20);
      expect(turn(90, 270)).toBe(-180);
    });
    await it('never shows 360', async () => {
      expect(wholeDegrees(359.6)).toBe(0);
      expect(wholeDegrees(359.4)).toBe(359);
    });
    await it('has eight points around the borders', async () => {
      expect(sector(337.4)).toBe(7);
      expect(sector(337.6)).toBe(0);
      expect(sector(22.4)).toBe(0);
      expect(sector(22.6)).toBe(1);
      expect(shortPoint(315)).toBe('NW');
      expect(longPoint(180)).toBe('South');
    });
    await it('eases over north and arrives', async () => {
      const first = ease(350, 10, 16)!;
      expect(turn(350, first) > 0 && turn(350, first) < 20).toBe(true);
      let at: number | null = 350;
      let frames = 0;
      let last = at;
      while (at !== null && frames < 500) {
        last = at;
        at = ease(at, 10, 16);
        frames++;
      }
      expect(frames < 60).toBe(true);
      expect(Math.abs(turn(last, 10)) < 0.05).toBe(true);
    });
    await it('moves as far in one long frame as in two short ones', async () => {
      const once = ease(0, 90, 32)!;
      const twice = ease(ease(0, 90, 16)!, 90, 16)!;
      expect(Math.abs(once - twice) < 1e-9).toBe(true);
    });
    await it('does not flicker between two numbers', async () => {
      expect(steadyDegrees(44, 44.6)).toBe(44);
      expect(steadyDegrees(44, 44.8)).toBe(45);
      expect(steadyDegrees(0, 359.5)).toBe(0);
      expect(steadyDegrees(null, 12.2)).toBe(12);
    });
  });
  await describe('words', async () => {
    await it('says a heading', async () => {
      expect(spokenHeading(315.2)).toBe('North-West, 315 degrees');
    });
    await it('says where the mark is', async () => {
      expect(wayToMark(350, 30)).toBe('40° to the right');
      expect(wayToMark(30, 350)).toBe('40° to the left');
      expect(wayToMark(359, 1)).toBe('Straight ahead');
      expect(wayToMark(0, 180)).toBe('Behind you');
    });
    await it('names the side of the declination', async () => {
      expect(declinationText(4.14, 'en')).toBe('4.1° east');
      expect(declinationText(-12, 'de')).toBe('12,0° west');
    });
  });
};
