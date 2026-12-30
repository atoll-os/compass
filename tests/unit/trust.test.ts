import { describe, expect, it } from '@gjsify/unit';

import { BETTER_MS, TrustFilter, WORSE_MS } from '../../src/core/trust.ts';

/** Judgements as [ms, accuracy]; the level after each, and at `end`. */
function levels(end: number, ...judgements: [number, number | null][]): string {
  const f = new TrustFilter();
  const seen = judgements.map(([at, accuracy]) => {
    f.push(at, accuracy);
    return f.level;
  });
  f.update(end);
  return [...seen, f.level].join(' ');
}

export default async () => {
  await describe('trust', async () => {
    await it('is unknown where the service does not say', async () => {
      expect(levels(9999, [0, null])).toBe('unknown unknown');
      expect(levels(9999, [0, -1])).toBe('unknown unknown');
    });
    await it('takes the first judgement at once', async () => {
      expect(levels(0, [0, 0])).toBe('none none');
      expect(levels(0, [0, -1], [5, 1])).toBe('unknown low low');
      expect(levels(0, [0, 3])).toBe('good good');
    });
    await it('makes no difference between 2 and 3', async () => {
      expect(levels(9999, [0, 3], [10, 2])).toBe('good good good');
    });
    await it('passes over a short relapse', async () => {
      expect(levels(9999, [0, 3], [100, 0], [100 + WORSE_MS - 1, 3])).toBe('good good good good');
    });
    await it('believes one that lasts, also without another judgement', async () => {
      expect(levels(100 + WORSE_MS - 1, [0, 3], [100, 0])).toBe('good good good');
      expect(levels(100 + WORSE_MS, [0, 3], [100, 0])).toBe('good good none');
    });
    await it('does not start again when the relapse changes, and takes what has held', async () => {
      expect(levels(100 + WORSE_MS, [0, 3], [100, 0], [1000, 1], [1500, 0])).toBe('good good good good low');
      expect(levels(100 + 2 * WORSE_MS, [0, 3], [100, 0], [1000, 1], [100 + WORSE_MS, 0])).toBe(
        'good good good low none',
      );
    });
    await it('gets better sooner, but not for a blink', async () => {
      expect(BETTER_MS < WORSE_MS).toBe(true);
      expect(levels(9999, [0, 0], [100, 2], [100 + BETTER_MS - 1, 0])).toBe('none none none none');
      expect(levels(100 + BETTER_MS, [0, 0], [100, 2])).toBe('none none good');
    });
    await it('says when to ask again', async () => {
      const f = new TrustFilter();
      f.push(0, 3);
      expect(f.update(50)).toBe(null);
      f.push(100, 0);
      expect(f.update(600)).toBe(WORSE_MS - 500);
    });
    await it('forgets', async () => {
      const f = new TrustFilter();
      f.push(0, 3);
      f.reset();
      expect(f.level).toBe('unknown');
      f.push(1, 0);
      expect(f.level).toBe('none');
    });
  });
};
