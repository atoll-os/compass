/** The position as it is shown: rounded, because nobody needs a doorstep to read a compass. */
import { _, fmt } from './i18n.ts';

export interface Fix {
  latitude: number;
  longitude: number;
  /** Radius in metres; 0 or less when unknown. */
  accuracy: number;
  /** Metres, or null when the source has none. */
  altitude: number | null;
}

/** GeoClue says "no altitude" with the smallest double. */
export function altitudeOf(value: number): number | null {
  return Number.isFinite(value) && value > -20_000 ? value : null;
}

/** Decimals of a degree that make sense: three are about 100 m, never finer. */
export function decimalsFor(accuracy: number): 1 | 2 | 3 {
  if (accuracy > 5000) return 1;
  if (accuracy > 500) return 2;
  return 3;
}

function part(value: number, decimals: number, positive: string, negative: string, locale?: string): string {
  const rounded = Number(value.toFixed(decimals));
  const text = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(rounded));
  return `${text}° ${rounded < 0 ? negative : positive}`;
}

/** "52.520° N, 13.405° E" */
export function positionText(fix: Fix, locale?: string): string {
  const d = decimalsFor(fix.accuracy);
  const lat = part(fix.latitude, d, _('N'), _('S'), locale);
  const lon = part(fix.longitude, d, _('E'), _('W'), locale);
  // two coordinates with decimal commas need another separator than a comma
  return `${lat} · ${lon}`;
}

export function roundingText(fix: Fix): string {
  const distance = { 3: _('100 m'), 2: _('1 km'), 1: _('10 km') }[decimalsFor(fix.accuracy)];
  return fmt(_('Rounded to about {distance}. Compass does not store or send your position.'), { distance });
}

/** Tens of metres: a phone's altitude is rarely better. */
export function altitudeText(altitude: number | null): string {
  if (altitude === null) return _('Unknown');
  return fmt(_('About {metres} m'), { metres: Math.round(altitude / 10) * 10 + 0 });
}
