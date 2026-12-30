import { describe, expect, it } from '@gjsify/unit';

import { altitudeOf, altitudeText, positionText, roundingText } from '../../src/core/position.ts';

const fix = { latitude: 52.520008, longitude: 13.404954, accuracy: 12, altitude: 38 };

export default async () => {
  await describe('position', async () => {
    await it('is never finer than about 100 m', async () => {
      expect(positionText(fix, 'en')).toBe('52.520° N · 13.405° E');
      expect(positionText(fix, 'de')).toBe('52,520° N · 13,405° E');
    });
    await it('is coarser when the fix is', async () => {
      expect(positionText({ ...fix, accuracy: 2000 }, 'en')).toBe('52.52° N · 13.40° E');
      expect(positionText({ ...fix, accuracy: 25000 }, 'en')).toBe('52.5° N · 13.4° E');
      expect(roundingText({ ...fix, accuracy: 25000 }).includes('10 km')).toBe(true);
    });
    await it('names the other hemispheres', async () => {
      expect(positionText({ ...fix, latitude: -33.8688, longitude: -70.6 }, 'en')).toBe(
        '33.869° S · 70.600° W',
      );
      expect(positionText({ ...fix, latitude: -0.0001, longitude: 0 }, 'en')).toBe('0.000° N · 0.000° E');
    });
    await it('rounds the altitude, and knows when there is none', async () => {
      expect(altitudeText(altitudeOf(38))).toBe('About 40 m');
      expect(altitudeText(altitudeOf(-3))).toBe('About 0 m');
      expect(altitudeText(altitudeOf(-Number.MAX_VALUE))).toBe('Unknown');
    });
  });
};
