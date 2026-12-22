// Numbers at the DSL boundary: points in metres, angles in radians or degrees, all finite. One unit
// slip is refused: degrees that are a usual fraction of π to the last digit. That is a guess, so the
// message says how to keep the value. Radians that look like degrees are never refused (leaf 25 of
// a spiral of 2.4 rad per leaf is 60).

import { Ts23dError } from './errors.ts';
import type { Vec3 } from './vec.ts';

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

/** Entries of a list or an object that an error prints before it cuts off. */
const SHOWN = 8;

/**
 * A value as the author wrote it: strings quoted, NaN and undefined by name. Cut short in depth and
 * length, so a mesh or a list that holds itself prints one line and never throws.
 */
export function show(v: unknown, depth = 3): string {
  if (typeof v === 'string') return `'${v}'`;
  if (typeof v === 'function') return 'a function';
  if (typeof v !== 'object' || v === null) return String(v);
  const list = Array.isArray(v) || ArrayBuffer.isView(v) ? (v as ArrayLike<unknown>) : undefined;
  if (depth === 0) return list ? '[…]' : '{ … }';
  // By index: `map` steps over a hole, which is what the message has to show.
  const all: readonly string[] = list
    ? Array.from({ length: Math.min(list.length, SHOWN + 1) }, (_, i) => show(list[i], depth - 1))
    : Object.entries(v)
        .slice(0, SHOWN + 1)
        .map(([k, x]) => `${k}: ${show(x, depth - 1)}`);
  const text = [...all.slice(0, SHOWN), ...(all.length > SHOWN ? ['…'] : [])].join(', ');
  return list ? `[${text}]` : `{ ${text} }`;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Three finite numbers. Read by index: `every` steps over the hole in `[0, , 1]`. */
export const isPoint = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && finite(v[0]) && finite(v[1]) && finite(v[2]);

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
  if (isPoint(v)) return v;
  return invalid(
    v === undefined ? `${where} is missing` : `${where} is ${show(v)}, not three finite numbers`,
    pointFix(v, eg),
  );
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

/** A finite angle in radians. */
export function checkRadians(where: string, v: unknown): void {
  checkNumber(where, v, 'give it in radians: Math.PI / 2 is a quarter turn');
}

/**
 * A finite angle in degrees. A multiple of π/12 up to one turn, exact to the last digits
 * (`Math.PI / 6`), is refused as radians; the same angle rounded (3.14) passes.
 */
export function checkDegrees(where: string, v: unknown): void {
  checkNumber(where, v, 'give it in degrees, e.g. 90');
  const twelfths = ((v as number) * 12) / Math.PI;
  const k = Math.round(twelfths);
  if (k !== 0 && Math.abs(k) <= 24 && Math.abs(twelfths - k) <= 1e-14 * Math.abs(k))
    invalid(
      `${where} is ${round(v as number)}, which is ${k * 15}° in radians`,
      `this one takes degrees: ${k * 15} (if you do mean ${round(v as number)}°, write that rounded number)`,
    );
}
