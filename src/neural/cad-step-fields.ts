// The field table of the CAD step program (cad-steps.ts): per op, every field with its check and
// default, the edge and face selectors, and the per-op rules across fields (a profile with area,
// a cone with a radius, one pattern kind). `normaliseCadStep` refuses unknown ops and fields,
// missing required fields and out-of-range numbers, fills the defaults, and raises T3D_CAD_PROGRAM
// naming the step index and field. It reuses the Blender field checks and re-codes their refusals.

import { isTs23dError } from '../core/index.ts';
import {
  type Check,
  type Field,
  int,
  list,
  num,
  oneOf,
  opt,
  pos,
  req,
  shape,
  text,
  vec3,
} from './blender-step-checks.ts';
import { fault } from './wire-errors.ts';

type Step = Readonly<Record<string, unknown>>;
type Pt = readonly [number, number];

const TURN = 2 * Math.PI;
/** Points closer than this (metres) are one point: the kernel would build a zero-length edge. */
const SAME_POINT = 1e-6;

export function cadInvalid(at: string, cause: string, fix: string): never {
  throw fault('T3D_CAD_PROGRAM', { cause: `cad ${at}: ${cause}`, fix });
}

/** Runs Blender field checks and re-codes their T3D_RECIPE_INVALID as T3D_CAD_PROGRAM. */
export function asCad<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (!isTs23dError(e) || e.code !== 'T3D_RECIPE_INVALID') throw e;
    const cause = e.message.replace(/^T3D_RECIPE_INVALID: blender /, '');
    throw fault('T3D_CAD_PROGRAM', { cause: `cad ${cause}`, fix: e.fix });
  }
}

export const cadId: Check = (v, at) =>
  typeof v === 'string' && /^[a-z][a-z0-9_]{0,62}$/.test(v)
    ? v
    : cadInvalid(
        at,
        `'${String(v)}' is not a solid id`,
        'name solids in snake_case: hub, bolt_holes',
      );
const sha256: Check = (v, at) =>
  typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
    ? v
    : cadInvalid(
        at,
        `'${String(v)}' is not a sha256`,
        "name the file by its request input's sha256",
      );
const axis = oneOf('x', 'y', 'z');
const at3 = opt(vec3, [0, 0, 0]);
const radians = num(-TURN, TURN);
const vec2 = list(num(), 2, 2);

const sameAt = (a: Pt, b: Pt): boolean =>
  Math.abs(a[0] - b[0]) < SAME_POINT && Math.abs(a[1] - b[1]) < SAME_POINT;

/** A closed 2D polygon (the last point joins the first): no repeated point, some area. */
const profile: Check = (v, at) => {
  const p = list(vec2, 3, 4096)(v, at) as Pt[];
  let twice = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length] as Pt;
    if (sameAt(a, b))
      cadInvalid(`${at}[${i}]`, 'repeats the next point', 'drop the repeated point');
    twice += a[0] * b[1] - b[0] * a[1];
  });
  if (Math.abs(twice) < 1e-12)
    cadInvalid(at, 'encloses no area', 'give the outline of a face, not a line');
  return p;
};

const near = { by: req(oneOf('near')), point: req(vec3), radius: req(pos) };

/** Which edges a fillet or chamfer takes; data, so both kernels read it the same way. */
export const edgeSelector: Check = (v, at) => {
  const by = (v as { by?: unknown } | null)?.by;
  if (by === 'all') return shape({ by: req(oneOf('all')) })(v, at);
  if (by === 'axis') return shape({ by: req(oneOf('axis')), axis: req(axis) })(v, at);
  if (by === 'near') return shape(near)(v, at);
  if (by === 'circle')
    return shape({
      by: req(oneOf('circle')),
      radius: req(pos),
      axis: opt(axis, 'z'),
      at: opt(num()),
    })(v, at);
  return cadInvalid(
    at,
    `by '${String(by)}' is not 'all', 'axis', 'circle' or 'near'`,
    "select edges with { by: 'circle', radius, at } or { by: 'near', point, radius }",
  );
};

/** Which faces a shell opens or a paint colours. */
export const faceSelector: Check = (v, at) => {
  const by = (v as { by?: unknown } | null)?.by;
  if (by === 'all') return shape({ by: req(oneOf('all')) })(v, at);
  if (by === 'near') return shape(near)(v, at);
  if (by === 'axis')
    return shape({ by: req(oneOf('axis')), axis: req(axis), side: opt(oneOf('+', '-')) })(v, at);
  return cadInvalid(
    at,
    `by '${String(by)}' is not 'all', 'axis' or 'near'`,
    "select faces with { by: 'axis', axis: 'z', side: '+' } or { by: 'near', point, radius }",
  );
};

const id = req(cadId);
const of = req(cadId);
const solid = { id, at: at3 };
const boolean = { id, a: req(cadId), b: req(cadId) };
const edgeOp = { id, of, edges: req(edgeSelector), size: req(pos) };

const FIELDS: Readonly<Record<string, Readonly<Record<string, Field>>>> = {
  box: { ...solid, size: req(list(pos, 3, 3)) },
  cylinder: { ...solid, r: req(pos), h: req(pos), axis: opt(axis, 'z') },
  cone: { ...solid, r0: req(num(0, 1e6)), r1: req(num(0, 1e6)), h: req(pos), axis: opt(axis, 'z') },
  sphere: { ...solid, r: req(pos) },
  torus: { ...solid, major: req(pos), minor: req(pos), axis: opt(axis, 'z') },
  revolve: {
    id,
    profile: req(profile),
    axis: opt(axis, 'z'),
    angle: opt(num(0, TURN, true), TURN),
  },
  extrude: { id, profile: req(profile), holes: opt(list(profile, 1, 256)), depth: req(pos) },
  loft: { id, sections: req(list(shape({ profile: req(profile), z: req(num()) }), 2, 64)) },
  sweep: { id, profile: req(profile), path: req(list(vec3, 2, 4096)) },
  union: boolean,
  subtract: boolean,
  intersect: boolean,
  pattern: {
    id,
    of,
    polar: opt(shape({ count: req(int(2, 1024)), axis: opt(axis, 'z'), start: opt(radians, 0) })),
    linear: opt(shape({ count: req(int(2, 1024)), step: req(vec3) })),
  },
  fillet: edgeOp,
  chamfer: edgeOp,
  shell: { id, of, faces: req(faceSelector), thickness: req(pos) },
  place: { id, of, at: req(vec3), rotate: opt(list(radians, 3, 3), [0, 0, 0]) },
  import: { id, file: req(sha256) },
  paint: { of, faces: req(faceSelector), strip: req(text(63)) },
};

/** Every op the program knows, in table order. */
export const CAD_OPS: readonly string[] = Object.keys(FIELDS);

/** Rules across the fields of one normalised step. */
function crossCheck(s: Step, at: string): void {
  const op = s['op'];
  if (op === 'cone' && s['r0'] === 0 && s['r1'] === 0)
    cadInvalid(at, 'has two zero radii', 'give r0 or r1 > 0 (one 0 makes a pointed cone)');
  if (op === 'torus' && (s['minor'] as number) >= (s['major'] as number))
    cadInvalid(at, 'minor radius reaches the axis', 'make minor < major');
  if (op === 'revolve' && (s['profile'] as Pt[]).some((p) => p[0] < 0))
    cadInvalid(
      `${at}.profile`,
      'crosses the axis',
      'give (radius ≥ 0, height) points: the profile is a half-section',
    );
  if (op === 'loft') {
    const z = (s['sections'] as { z: number }[]).map((x) => x.z);
    if (z.some((v, i) => i > 0 && v <= (z[i - 1] as number)))
      cadInvalid(`${at}.sections`, `z [${z.join(', ')}] does not rise`, 'order sections by z');
  }
  if (op === 'sweep') {
    const p = s['path'] as (readonly number[])[];
    p.forEach((a, i) => {
      const b = p[i + 1];
      if (b && a.every((c, k) => Math.abs(c - (b[k] as number)) < SAME_POINT))
        cadInvalid(
          `${at}.path[${i + 1}]`,
          'repeats the point before it',
          'drop the repeated point',
        );
    });
  }
  if (op === 'pattern') {
    if ((s['polar'] === undefined) === (s['linear'] === undefined))
      cadInvalid(at, 'needs exactly one of polar, linear', 'give polar: { count } or linear');
    const step = (s['linear'] as { step?: number[] } | undefined)?.step;
    if (step?.every((c) => Math.abs(c) < SAME_POINT))
      cadInvalid(`${at}.linear.step`, 'does not move', 'give the offset between copies');
  }
}

/** One step checked and with its defaults filled; `index` only names it in errors. */
export function normaliseCadStep(step: unknown, index: number): Step {
  const op = (step as { op?: unknown } | null)?.op;
  if (typeof op !== 'string' || !Object.hasOwn(FIELDS, op))
    cadInvalid(`step ${index}`, `unknown op '${String(op)}'`, `use one of: ${CAD_OPS.join(', ')}`);
  const name = op as string;
  const at = `step ${index} (${name})`;
  const out = asCad(() =>
    shape({ op: req(oneOf(name)), ...FIELDS[name], upTo: opt(int(0, 2)) })(step, at),
  ) as Step;
  crossCheck(out, at);
  return out;
}
