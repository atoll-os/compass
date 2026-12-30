import { describe, expect, it } from '@gjsify/unit';

import { turn } from '../../src/core/angles.ts';
import { decimalYear, magneticField, modelCovers } from '../../src/core/declination.ts';
import { COEFFICIENTS } from '../../src/core/wmm-2025.ts';
import { TEST_VALUES } from './wmm-values.ts';

export default async () => {
  await describe('declination', async () => {
    await it('has all of the model', async () => {
      expect(COEFFICIENTS.length).toBe(90);
      expect(TEST_VALUES.length).toBe(100);
    });
    await it("agrees with NOAA's 100 test values", async () => {
      for (const [year, height, lat, lon, declination, horizontal] of TEST_VALUES) {
        const field = magneticField(lat, lon, year, height);
        // the file has two decimals
        expect(Math.abs(turn(declination, field.declination)) <= 0.0051).toBe(true);
        expect(Math.abs(field.horizontal - horizontal) < 0.01).toBe(true);
      }
    });
    await it('knows where a compass is of no use', async () => {
      expect(magneticField(86, 140, 2026).usable).toBe(false);
      expect(magneticField(52.5, 13.4, 2026).usable).toBe(true);
    });
    await it('gives a number at the poles', async () => {
      expect(Number.isFinite(magneticField(90, 0, 2026).declination)).toBe(true);
      expect(Number.isFinite(magneticField(-90, 0, 2026).declination)).toBe(true);
    });
    await it('knows its years', async () => {
      expect(decimalYear(new Date('2026-07-02T12:00:00Z'))).toBe(2026.5);
      expect(modelCovers(new Date('2029-12-31T00:00:00Z'))).toBe(true);
      expect(modelCovers(new Date('2030-01-01T00:00:00Z'))).toBe(false);
    });
  });
};
