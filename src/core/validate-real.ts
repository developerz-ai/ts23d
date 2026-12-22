// The real-world numbers a recipe declares (`real`, its measures, every tolerance): lengths in
// metres, and a tolerance above its default only with a written reason. Also the default
// tolerances the QA gates and joints read, so the cap and the `why` rule agree.

import type { Measure, RealDimensions } from './definition.ts';
import { Ts23dError } from './errors.ts';
import { checkKeys, checkWord, type Keys } from './suggest.ts';
import { show } from './units-check.ts';

/** Default relative tolerances (QA `measures`, `proportions`, `joints`) and the hard cap. */
export const TOLERANCE = { measure: 0.02, proportions: 0.05, joint: 0.2, max: 0.5 } as const;

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

/**
 * A tolerance is finite, in (0, TOLERANCE.max]; above its default it needs a non-empty `why`
 * so a loose number is a recorded decision, never a fudge to make a gate pass.
 */
export function checkTolerance(
  t: number | undefined,
  dflt: number,
  why: string | undefined,
  where: string,
): void {
  if (t === undefined) return;
  if (!(Number.isFinite(t) && t > 0 && t <= TOLERANCE.max))
    invalid(
      `${where} tolerance ${t} is outside (0, ${TOLERANCE.max}]`,
      `use a fraction: ${dflt} = ±${dflt * 100}% (the default); re-derive the number from the sources rather than widening it`,
    );
  if (t > dflt && !why?.trim())
    invalid(
      `${where} tolerance ${t} is above the ${dflt} default without a why`,
      `say why it may be that loose: tolerance: ${t}, why: 'stylised design, no spec sheet'`,
    );
}

export const positive = (v: unknown): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

const MEASURE: Keys<Measure> = {
  label: true,
  value: true,
  axis: true,
  parts: true,
  between: true,
  tolerance: true,
  why: true,
  source: true,
};
const AXES = { x: true, y: true, z: true } as const;

function checkMeasure(asset: string, m: Measure): void {
  const where = `'${asset}' measure ${show(m?.label)}`;
  if (typeof m !== 'object' || m === null || typeof m.label !== 'string')
    invalid(
      `'${asset}' has a measure without a label`,
      "write { label: 'gauge', value: 1.435, axis: 'y', between: ['rail_l', 'rail_r'] }",
    );
  checkKeys(where, m, MEASURE, { name: 'label', part: 'parts', size: 'value', sources: 'source' });
  if (!positive(m.value))
    invalid(
      `${where} value ${show(m.value)} is not a positive length`,
      'give the spec value in metres',
    );
  checkWord(`${where} axis`, m.axis, AXES);
  checkTolerance(m.tolerance, TOLERANCE.measure, m.why, where);
  const fix = "between: ['a', 'b'] — exactly two parts, centre to centre";
  const between: unknown = m.between;
  if ((m.parts === undefined) === (between === undefined))
    invalid(
      `${where} has ${m.parts ? 'both parts and between' : 'neither parts nor between'}`,
      `${fix}; or parts: ['a', …] for the extent of those parts, never both`,
    );
  if (between !== undefined && !(Array.isArray(between) && between.length === 2))
    invalid(`${where} between is ${JSON.stringify(between)}, not two part names`, fix);
  if (m.parts !== undefined && !(Array.isArray(m.parts) && m.parts.length > 0))
    invalid(`${where} parts is ${show(m.parts)}, not a list`, "write an array: parts: ['wheel_0']");
}

const REAL: Keys<RealDimensions> = {
  length: true,
  width: true,
  height: true,
  tolerance: true,
  why: true,
  measures: true,
  mass: true,
  massTolerance: true,
};

/** `real`: known keys, the three outer sizes, and every measure. */
export function checkReal(name: string, real: RealDimensions): void {
  checkKeys(`'${name}' real`, real, REAL, {
    depth: 'width',
    weight: 'mass',
    x: 'length',
    y: 'width',
    z: 'height',
    sources: "`sources` goes beside `real`: defineAsset({ real: { … }, sources: ['…'] })",
  });
  for (const axis of ['length', 'width', 'height'] as const)
    if (!positive(real[axis]))
      invalid(
        real[axis] === undefined
          ? `'${name}' real has no ${axis}`
          : `'${name}' real.${axis} ${show(real[axis])} is not a positive length`,
        'give the overall dimension in metres from the sources: length along X, width along Y, height along Z',
      );
  checkTolerance(real.tolerance, TOLERANCE.proportions, real.why, `'${name}' real`);
  for (const m of real.measures ?? []) checkMeasure(name, m);
}
