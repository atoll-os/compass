/**
 * CompassHeading is where the device's own top edge points, whatever the screen shows. A screen turned to
 * landscape has another edge at its top, so the dial shows the heading less that turn.
 */
import { normalize } from './angles.ts';

/** One entry of Mutter's DisplayConfig, reduced to what counts here. */
export interface Screen {
  /** 0 to 7: quarter turns, and from 4 on the same mirrored. */
  transform: number;
  primary: boolean;
  builtin: boolean;
}

/** Clockwise degrees the device is turned for what the screen shows: 90 with its left edge up. */
export function screenTurn(screens: readonly Screen[]): number {
  // the sensor sits in the device: an external monitor's turn says nothing about it
  const own = screens.find((s) => s.builtin) ?? screens.find((s) => s.primary) ?? screens[0];
  return own ? (own.transform % 4) * 90 : 0;
}

export function screenHeading(deviceHeading: number, turned: number): number {
  return normalize(deviceHeading - turned);
}
