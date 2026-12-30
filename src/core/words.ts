/** Directions in words. */
import { sector, turn, wholeDegrees } from './angles.ts';
import { _, fmt } from './i18n.ts';

/** The short names, as the dial and the readout show them. */
export function shortPoint(degrees: number): string {
  // TRANSLATORS: the points of the compass, as short as a compass has them.
  return [_('N'), _('NE'), _('E'), _('SE'), _('S'), _('SW'), _('W'), _('NW')][sector(degrees)]!;
}

/** The full names, for a screen reader. */
export function longPoint(degrees: number): string {
  return [
    _('North'),
    _('North-East'),
    _('East'),
    _('South-East'),
    _('South'),
    _('South-West'),
    _('West'),
    _('North-West'),
  ][sector(degrees)]!;
}

/** "North-West, 315 degrees" */
export function spokenHeading(degrees: number): string {
  return fmt(_('{direction}, {degrees} degrees'), {
    direction: longPoint(degrees),
    degrees: wholeDegrees(degrees),
  });
}

/** Where the marked direction is from here: "40° to the right". */
export function wayToMark(heading: number, mark: number): string {
  const gap = Math.round(turn(heading, mark));
  if (Math.abs(gap) <= 2) return _('Straight ahead');
  if (Math.abs(gap) >= 178) return _('Behind you');
  return fmt(gap > 0 ? _('{degrees}° to the right') : _('{degrees}° to the left'), {
    degrees: Math.abs(gap),
  });
}

/** "4.1° east", for the difference between magnetic and true north. */
export function declinationText(degrees: number, locale?: string): string {
  const size = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    Math.abs(degrees),
  );
  // TRANSLATORS: how far magnetic north is from true north
  return fmt(degrees < 0 ? _('{degrees}° west') : _('{degrees}° east'), { degrees: size });
}
