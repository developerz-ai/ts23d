// Numbers at the DSL boundary: points in metres, angles in radians or degrees. The unit slips no
// later gate can see are refused here (a wheel yawed by 90 rad is still a valid wheel), but only
// when the value gives itself away.

import { Ts23dError } from './errors.ts';
import type { Vec3 } from './vec.ts';

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

/** A value as the author wrote it: strings quoted, NaN and undefined by name. */
export function show(v: unknown): string {
  if (typeof v === 'string') return `'${v}'`;
  if (Array.isArray(v)) return `[${v.map(show).join(', ')}]`;
  if (typeof v !== 'object' || v === null) return String(v);
  return `{ ${Object.entries(v)
    .map(([k, x]) => `${k}: ${show(x)}`)
    .join(', ')} }`;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** What to write instead of `v`, where three finite numbers belong. */
function pointFix(v: unknown, eg: string): string {
  if (Array.isArray(v)) {
    if (v.length !== 3) return `give all three: ${eg}`;
    if (v.every((c) => typeof c === 'string' && c.trim() !== '' && Number.isFinite(Number(c))))
      return `drop the quotes: [${v.join(', ')}]`;
    return `an input of that maths was undefined or zero: give three finite numbers, ${eg}`;
  }
  const o = v as { x?: unknown; y?: unknown; z?: unknown } | null | undefined;
  if (typeof o === 'object' && o !== null && finite(o.x))
    return `write an array: [${show(o.x)}, ${show(o.y ?? 0)}, ${show(o.z ?? 0)}]`;
  return `give three numbers: ${eg}`;
}

/** `v` is [x, y, z], all finite. `eg` shows the option as it should be written. */
export function checkPoint(where: string, v: unknown, eg = '[x, y, z] in metres'): Vec3 {
  if (!(Array.isArray(v) && v.length === 3 && v.every(finite)))
    invalid(
      v === undefined ? `${where} is missing` : `${where} is ${show(v)}, not three finite numbers`,
      pointFix(v, eg),
    );
  return v as unknown as Vec3;
}

/** `v` is a finite number; `least` adds a floor ('above' excludes it). */
export function checkNumber(
  where: string,
  v: unknown,
  fix: string,
  least?: { readonly above?: number; readonly from?: number },
): void {
  if (!finite(v))
    invalid(
      v === undefined
        ? `${where} is missing`
        : typeof v === 'number'
          ? `${where} is not finite (${v})`
          : `${where} is ${show(v)}, not a number`,
      fix,
    );
  const { above = -Infinity, from = -Infinity } = least ?? {};
  if (!((v as number) > above && (v as number) >= from))
    invalid(`${where} is ${v}, below ${from > above ? `${from}` : `or at ${above}`}`, fix);
}

const round = (v: number): number => +v.toPrecision(5);

/**
 * A finite angle in radians. A whole multiple of 15 beyond a full turn (45, 90, −180) is degrees:
 * a spiral of 2.39996 rad per leaf passes, at any count.
 */
export function checkRadians(where: string, v: unknown): void {
  checkNumber(where, v, 'give it in radians: Math.PI / 2 is a quarter turn');
  const a = v as number;
  if (Math.abs(a) >= 15 && a % 15 === 0)
    invalid(
      `${where} is ${a} radians, which looks like ${a} degrees`,
      `write (${a} * Math.PI) / 180 = ${round((a * Math.PI) / 180)}; if ${a} radians is meant, take the full turns off`,
    );
}

/**
 * A finite angle in degrees. Refused as radians, up to a full turn: a multiple of π/12
 * (`Math.PI / 6`), and quarter turns typed by hand (1.57, 3.14 and 6.28 are within 0.06% of one).
 */
export function checkDegrees(where: string, v: unknown): void {
  checkNumber(where, v, 'give it in degrees, e.g. 90');
  const twelfths = ((v as number) * 12) / Math.PI;
  const k = Math.round(twelfths);
  const slack = k % 6 === 0 ? 6e-4 * Math.abs(k) : 1e-9;
  if (k !== 0 && Math.abs(k) <= 24 && Math.abs(twelfths - k) <= slack)
    invalid(
      `${where} is ${round(v as number)}, which is ${k * 15}° in radians`,
      `this one takes degrees: ${k * 15}`,
    );
}
