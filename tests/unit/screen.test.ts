import { describe, expect, it } from '@gjsify/unit';

import { screenHeading, screenTurn } from '../../src/core/screen.ts';

const own = (transform: number) => ({ transform, primary: true, builtin: true });

export default async () => {
  await describe('the screen’s turn', async () => {
    await it('leaves an upright device alone', async () => {
      expect(screenHeading(123, screenTurn([own(0)]))).toBe(123);
      expect(screenTurn([])).toBe(0);
    });
    await it('follows a device on its side', async () => {
      // its top edge points east; with the left edge up (Mutter's 90) the screen's top points north
      expect(screenHeading(90, screenTurn([own(1)]))).toBe(0);
      // with the right edge up (270) it points south
      expect(screenHeading(90, screenTurn([own(3)]))).toBe(180);
      expect(screenHeading(90, screenTurn([own(2)]))).toBe(270);
    });
    await it('ignores an external monitor, even as the primary one', async () => {
      expect(
        screenTurn([
          { transform: 0, primary: true, builtin: false },
          { ...own(1), primary: false },
        ]),
      ).toBe(90);
    });
  });
};
