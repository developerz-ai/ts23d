// Validates a part's Motion at the DSL boundary: finite numbers, real axes, and linkages that can
// actually turn (a rod longer than its crank's reach off the slide line, a slide line across the
// axle). Bad input throws T3D_RECIPE_INVALID with a fix, never a NaN keyframe in the GLB.

import * as dmath from './dmath.ts';
import { Ts23dError } from './errors.ts';
import { boundsOf, type Mesh } from './mesh.ts';
import type { Motion, Tread } from './motion.ts';
import { across } from './motion-pose.ts';
import { checkKeys } from './suggest.ts';
import { checkDegrees, checkNumber, checkPoint, show } from './units-check.ts';
import { cross, dot, length, normalize, sub, type Vec3 } from './vec.ts';

const EPS = 1e-6;

type Options<K extends Motion['kind']> = Readonly<
  Record<Exclude<keyof Extract<Motion, { kind: K }>, 'kind'>, true>
>;
const LINKAGE = { axis: true, centre: true, pin: true, line: true, hz: true } as const;
/** Every Motion kind and its options: tsc fails when the union gains or loses one. */
const KINDS: { readonly [K in Motion['kind']]: Options<K> } = {
  spin: { axis: true, rps: true },
  slide: { offset: true, hz: true, oneWay: true },
  sway: { axis: true, degrees: true, hz: true, oneWay: true },
  orbit: { axis: true, arm: true, hz: true },
  crank: LINKAGE,
  piston: LINKAGE,
  tread: { path: true, pitch: true },
};
export const MOTION_KINDS = Object.keys(KINDS) as readonly Motion['kind'][];
/** Other words for our options. */
const MEANT = {
  deg: 'degrees',
  angle: 'degrees',
  amplitude: 'degrees',
  rpm: 'rps is revolutions per second: rpm / 60',
  frequency: 'hz',
  center: 'centre',
  distance: 'offset',
  oneway: 'oneWay',
} as const;

function fail(part: string, cause: string, fix: string): never {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause: `part '${part}' motion: ${cause}`, fix });
}

const EXAMPLE = { axis: '[0, 1, 0]', offset: '[0, 0.9, 0]' } as const;
const at = (part: string, what: string): string => `part '${part}' motion: ${what}`;

const vector = (part: string, what: string, v: unknown): Vec3 =>
  checkPoint(at(part, what), v, `${what}: ${what === 'offset' ? EXAMPLE.offset : EXAMPLE.axis}`);

const rate = (part: string, what: 'hz' | 'rps', v: unknown): void =>
  checkNumber(
    at(part, what),
    v,
    what === 'rps'
      ? 'give revolutions per second, e.g. rps: 2'
      : 'give cycles per second, e.g. hz: 0.5',
  );

function axisOf(part: string, v: unknown, what = 'axis'): Vec3 {
  const a = vector(part, what, v);
  if (length(a) < EPS)
    fail(part, `${what} is zero`, `point ${what} along the hinge or axle, e.g. [0, 1, 0]`);
  return normalize(a);
}

/** A belt needs a loop to ride (≥ 3 finite points) and a positive link pitch. */
function checkTread(part: string, m: Tread): void {
  const path: readonly (readonly number[])[] = Array.isArray(m.path) ? m.path : [];
  if (path.length < 3)
    fail(
      part,
      `tread path has ${path.length} point(s)`,
      "give the belt's closed centre line in the part's space: at least 3 points",
    );
  const bad = path.findIndex((p) => !(p.length === 3 && p.every(Number.isFinite)));
  if (bad >= 0)
    fail(part, `tread path point ${bad} is [${path[bad]?.join(', ')}]`, 'give three finite metres');
  if (!(Number.isFinite(m.pitch) && m.pitch > 0))
    fail(
      part,
      `tread pitch ${m.pitch} is not a length > 0`,
      'pitch is the link pitch in metres (× 2 for alternating links), e.g. 0.15',
    );
}

/** Throws T3D_RECIPE_INVALID when `m` cannot be baked into a clean, closed loop. */
export function checkMotion(part: string, m: Motion): void {
  if (typeof m !== 'object' || m === null || Array.isArray(m))
    fail(
      part,
      `it is ${show(m)}, not one motion`,
      "write motion: { kind: 'spin', axis: [0, 1, 0], rps: 1 }; a second motion goes on a part inside this one",
    );
  const kind: unknown = (m as { kind?: unknown }).kind;
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind))
    fail(
      part,
      `unknown kind ${typeof kind === 'string' ? `'${kind}'` : String(kind)}`,
      `kind is one of ${MOTION_KINDS.map((k) => `'${k}'`).join(', ')} (a hinge swing is kind: 'sway' with oneWay: true)`,
    );
  checkKeys(`part '${part}' motion '${m.kind}'`, m, { kind: true, ...KINDS[m.kind] }, MEANT);
  if (m.kind === 'tread') {
    checkTread(part, m);
    return;
  }
  rate(part, m.kind === 'spin' ? 'rps' : 'hz', m.kind === 'spin' ? m.rps : m.hz);
  switch (m.kind) {
    case 'spin':
      axisOf(part, m.axis);
      return;
    case 'sway':
      axisOf(part, m.axis);
      checkDegrees(at(part, 'degrees'), m.degrees);
      return;
    case 'slide':
      vector(part, 'offset', m.offset);
      return;
    case 'orbit': {
      const u = axisOf(part, m.axis);
      vector(part, 'arm', m.arm);
      if (length(across(m.arm, u)) < EPS)
        fail(
          part,
          'orbit arm has no length across the axis',
          'arm = crank pin − axle centre at rest',
        );
      return;
    }
    case 'crank':
    case 'piston': {
      const u = axisOf(part, m.axis);
      const l = axisOf(part, m.line, 'line');
      vector(part, 'centre', m.centre);
      vector(part, 'pin', m.pin);
      if (Math.abs(dot(u, l)) > 1e-3)
        fail(
          part,
          'line is not normal to the crank axis',
          'slide the small end in the plane the crank turns in',
        );
      const arm = across(sub(m.pin, m.centre), u);
      const r = length(arm);
      if (r < EPS)
        fail(
          part,
          'pin sits on the axle (zero throw)',
          'put pin on the crank pin, centre on the axle',
        );
      if (Math.abs(dot(m.pin, l)) < EPS)
        fail(
          part,
          'the rod stands square to its line at rest',
          'the pivot is the small end; pin is the big end along the line',
        );
      // Off the line: the axial offset is fixed; across it the pin swings ± r about the centre.
      const w = cross(u, l);
      const reach = dmath.hypot(dot(m.pin, u), Math.abs(dot(sub(m.pin, arm), w)) + r);
      if (reach >= length(m.pin) - EPS)
        fail(
          part,
          `rod ${length(m.pin).toFixed(3)} m cannot reach a crank swinging ${reach.toFixed(3)} m off its line`,
          'lengthen the rod (pivot further from the pin) or shorten the throw',
        );
      return;
    }
  }
}

/**
 * A spin or sway about a line far from the mesh, on a part that says neither `at` nor `parent`:
 * the mesh was modelled in place and the pivot forgotten, so a wheel would orbit the origin.
 * Writing `at` (also [0, 0, 0]) says the pivot is meant.
 */
export function checkPivot(part: string, m: Motion, mesh: Mesh): void {
  if (m.kind !== 'spin' && m.kind !== 'sway') return;
  const { min, max } = boundsOf(mesh);
  const mid: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const away = length(across(mid, normalize(m.axis)));
  if (!(away > length(sub(max, min)))) return;
  const [x, y, z] = mid.map((v) => +v.toFixed(3));
  fail(
    part,
    `it turns about the origin, ${away.toFixed(2)} m from its mesh, because it has no pivot`,
    `model the mesh round [0, 0, 0] and put the part in place: at: [${x}, ${y}, ${z}] (the hinge or the axle); if it is meant to orbit the origin, write at: [0, 0, 0]`,
  );
}
