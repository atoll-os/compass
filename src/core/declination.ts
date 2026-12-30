/**
 * How far magnetic north is from true north at a place, from the World Magnetic Model. No network: the
 * coefficients are in wmm-2025.ts. The method is that of the WMM's technical report (geodetic to geocentric
 * coordinates, a sum of spherical harmonics, and back).
 */
import { COEFFICIENTS, EPOCH, VALID_UNTIL } from './wmm-2025.ts';

const DEGREE = 12;
/** The model's reference radius, and WGS 84's axis (km) and squared eccentricity. */
const RADIUS = 6371.2;
const AXIS = 6378.137;
const FLATTENING = 1 / 298.257223563;
const E2 = FLATTENING * (2 - FLATTENING);
/** Below this horizontal field (nT) a compass is of no use: around the magnetic poles (WMM's blackout zone). */
const BLACKOUT = 2000;

export interface MagneticField {
  /** Degrees to add to a magnetic direction for the true one; positive is east. */
  declination: number;
  /** The horizontal part of the field, in nT: what turns a needle. */
  horizontal: number;
  /** False near the magnetic poles, where the declination says nothing. */
  usable: boolean;
}

export function decimalYear(date: Date): number {
  const year = date.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  return year + (date.getTime() - start) / (Date.UTC(year + 1, 0, 1) - start);
}

/** Whether the model still covers a date. After it the result drifts, slowly. */
export function modelCovers(date: Date): boolean {
  const year = decimalYear(date);
  return year >= EPOCH && year < VALID_UNTIL;
}

export function magneticField(
  latitude: number,
  longitude: number,
  year: number,
  heightKm = 0,
): MagneticField {
  const rad = Math.PI / 180;
  // at a pole itself every direction is south, and the sum divides by zero
  const lat = Math.max(-89.9999, Math.min(89.9999, latitude)) * rad;
  const lon = longitude * rad;

  const curve = AXIS / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  const p = (curve + heightKm) * Math.cos(lat);
  const z = (curve * (1 - E2) + heightKm) * Math.sin(lat);
  const r = Math.hypot(p, z);
  const cos = z / r; // of the geocentric colatitude
  const sin = p / r;

  // Schmidt semi-normalized Legendre functions and their derivatives by the colatitude
  const P: number[][] = [[1]];
  const D: number[][] = [[0]];
  for (let n = 1; n <= DEGREE; n++) {
    P[n] = [];
    D[n] = [];
    for (let m = 0; m < n; m++) {
      const k = Math.sqrt(n * n - m * m);
      const a = (2 * n - 1) / k;
      const b = Math.sqrt((n - 1) ** 2 - m * m) / k;
      P[n]![m] = a * cos * P[n - 1]![m]! - b * (P[n - 2]?.[m] ?? 0);
      D[n]![m] = a * (cos * D[n - 1]![m]! - sin * P[n - 1]![m]!) - b * (D[n - 2]?.[m] ?? 0);
    }
    const f = n === 1 ? 1 : Math.sqrt(1 - 1 / (2 * n));
    P[n]![n] = f * sin * P[n - 1]![n - 1]!;
    D[n]![n] = f * (sin * D[n - 1]![n - 1]! + cos * P[n - 1]![n - 1]!);
  }

  const years = year - EPOCH;
  let north = 0;
  let east = 0;
  let down = 0;
  for (const [n, m, g0, h0, gYear, hYear] of COEFFICIENTS) {
    const g = g0 + years * gYear;
    const h = h0 + years * hYear;
    const scale = (RADIUS / r) ** (n + 2);
    const along = g * Math.cos(m * lon) + h * Math.sin(m * lon);
    north += scale * along * D[n]![m]!;
    east += (scale * m * (g * Math.sin(m * lon) - h * Math.cos(m * lon)) * P[n]![m]!) / sin;
    down -= scale * (n + 1) * along * P[n]![m]!;
  }

  // from the sphere's vertical to the ellipsoid's
  const tilt = Math.asin(cos) - lat;
  const x = north * Math.cos(tilt) - down * Math.sin(tilt);
  const horizontal = Math.hypot(x, east);
  return { declination: Math.atan2(east, x) / rad, horizontal, usable: horizontal >= BLACKOUT };
}
