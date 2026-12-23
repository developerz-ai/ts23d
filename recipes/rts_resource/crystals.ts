// Sunstone: six-sided amber crystals with the uneven faces and off-centre points real quartz has,
// grown in clusters. Each stands a quarter of its length down in the rock and is darkest there, so
// it comes out of the ground instead of standing on it. Harvested ones are broken, not sliced: two
// or three steep fracture faces meeting in a splintered edge.

import {
  add,
  dmath,
  hex,
  type Lod,
  type Mesh,
  mappedOnto,
  merge,
  normalize,
  place,
  type Rng,
  scale,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cut, type Facet, facets, type Plane, plane } from '../_lib/rts/facets.ts';
import { STRIP_INSET, trueBand } from '../_lib/terrain/strip-inset.ts';
import { SUNSTONE_FACE } from './strips.ts';

/** Deep in the rock, the body of the crystal, its lit point, and a fresh break. */
const DEEP = hex('#4a1c05');
const BODY = hex('#cf6d10');
const POINT = hex('#ffcf66');
const BREAK = hex('#f2a94a');

/** Share of a crystal's length that is under its seat. */
export const ROOT = 0.25;

export type CrystalState = 'whole' | 'broken' | 'stub';

const mix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  add(a, scale(sub(b, a), Math.min(1, Math.max(0, t))));

/** Height a crystal of length `h` still has: all of it, a stump knee-high over the rock, a stub at the seat. */
const LEFT: Readonly<Record<CrystalState, number>> = { whole: 1, broken: 0.26, stub: 0.16 };

/** One crystal along +Z, `r` across its corners, `h` from seat to point; the seat is z = 0. A `loose` one
 *  lies on the ground, where the end it broke off at is in sight. */
export function crystal(
  lod: Lod,
  r: number,
  h: number,
  state: CrystalState,
  rng: Rng,
  loose = false,
): Mesh {
  const sides = lod === 2 ? 4 : 6;
  const flat = r * dmath.cos(Math.PI / sides);
  const planes: Plane[] = [];
  for (let k = 0; k < sides; k++) {
    const a = ((k + 0.5) / sides) * Math.PI * 2;
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    // Growth is never even: each side stands at its own distance and leans in a little (far away
    // they are even: uneven ones meet in slivers worth a triangle each).
    const own = flat * (lod === 2 ? 0.92 : rng.range(0.82, 1));
    planes.push(plane([c, s, 0.035], [c * own, s * own, 0]));
    if (state === 'whole')
      // The point: one face per side, at quartz's 52°, meeting near the axis at uneven heights.
      planes.push(
        plane([c * 0.79, s * 0.79, 0.61], [0, 0, h * (lod === 2 ? 1 : rng.range(0.97, 1.04))]),
      );
  }
  if (state !== 'whole') {
    const top = h * LEFT[state];
    const a = rng.range(0, Math.PI * 2);
    const n = lod === 2 ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const b = a + (i * Math.PI * 2) / 3 + rng.range(-0.4, 0.4);
      const steep = i === 0 ? 0.55 : rng.range(0.8, 1.3);
      planes.push(
        plane(
          [dmath.cos(b) * steep, dmath.sin(b) * steep, 1],
          [dmath.cos(b) * r * 0.25 * i, dmath.sin(b) * r * 0.25 * i, top],
        ),
      );
    }
  }
  const root = -h * ROOT;
  const top = h * LEFT[state];
  // Two bands: the shaded foot, then the body, so the dark at the seat ends near the seat.
  const waist = Math.min(0.14 * h, top * 0.45);
  const tone = (p: Vec3, n: Vec3, onRim: boolean): Vec3 => {
    if (loose && n[2] < -0.9) return BREAK;
    if (p[2] <= waist + 1e-6 && !loose)
      return mix(DEEP, BODY, dmath.pow((p[2] - root) / (waist - root), 2));
    const up = (p[2] - waist) / (h - waist);
    const broken = state !== 'whole' && n[2] > 0.35;
    if (broken) return onRim ? mix(BREAK, POINT, 0.7) : BREAK;
    // Edges catch the light, more the higher they are; the faces stay deep.
    return mix(mix(BODY, POINT, 0.65 * up), POINT, onRim ? 0.15 + 0.6 * up : 0);
  };
  // Clear of every side: the six planes alone shape it.
  const box: Vec3 = [r * 1.6, r * 1.6, h * 1.1];
  const solid = (extra: Plane): Facet[] => cut(box, [...planes, extra]);
  const level = (f: Facet, up: 1 | -1): boolean => f.n[2] * up > 0.999;
  // The band shows up close, on the big ones.
  if (lod > 0 || r < 0.16)
    return faced(
      facets(solid({ n: [0, 0, -1], d: -root }), {
        rim: 0,
        color: tone,
        strip: SUNSTONE_FACE,
        skip: (f) => !loose && level(f, -1),
      }),
      rng,
    );
  const foot = cut(box, [...planes, { n: [0, 0, 1], d: waist }, { n: [0, 0, -1], d: -root }]);
  return faced(
    merge([
      facets(foot, {
        rim: 0,
        color: tone,
        strip: SUNSTONE_FACE,
        skip: (f) => level(f, 1) || level(f, -1),
      }),
      facets(solid({ n: [0, 0, -1], d: -waist }), {
        rim: r * 0.16,
        color: tone,
        strip: SUNSTONE_FACE,
        skip: (f) => level(f, -1),
      }),
    ]),
    rng,
  );
}

/** Lays the inside (strips.ts) on a crystal along +Z: along each face, whole across it. */
function faced(m: Mesh, rng: Rng): Mesh {
  const rect = stripRect(SUNSTONE_FACE);
  const uvs = new Float32Array(m.uvs.length);
  const start = rng.fork('inside').next();
  for (let v = 0; v < m.positions.length / 3; v++) {
    const at = (a: Float32Array, k: number): number => a[v * 3 + k] ?? 0;
    const [nx, ny] = [at(m.normals, 0), at(m.normals, 1)];
    const l = dmath.hypot(nx, ny) || 1;
    // Across the face: square to its way out, level. No face is wider than the row.
    const across = (at(m.positions, 1) * nx - at(m.positions, 0) * ny) / l;
    const share = Math.min(1, Math.max(0, 0.5 + across / BAND));
    uvs[v * 2] = rect.u0 + (at(m.positions, 2) / rect.metres + start) * (rect.u1 - rect.u0);
    uvs[v * 2 + 1] = rect.v0 + (STRIP_INSET + share * (1 - 2 * STRIP_INSET)) * (rect.v1 - rect.v0);
  }
  return mappedOnto({ ...m, uvs }, SUNSTONE_FACE);
}
/** Metres across the painted part of the strip's row. */
const BAND = trueBand(0.6);

/** Yaw and pitch that tilt +Z onto direction d. */
export const aim = (d: Vec3): { yaw: number; pitch: number } => {
  const u = normalize(d);
  return { yaw: dmath.atan2(u[1], u[0]), pitch: dmath.acos(Math.max(-1, Math.min(1, u[2]))) };
};

export interface Cluster {
  /** Where the cluster comes out of the rock, and which way it grows. */
  readonly at: Vec3;
  readonly lean: Vec3;
  /** Crystals in it, and the length of its leader. */
  readonly n: number;
  readonly h: number;
  /** Needles in the crack about its foot; not where one looks straight at their ends. */
  readonly needles?: boolean;
}

/** How much of the way to the leader's root the others go down. */
const DEPTH = 0.75;

/** A cluster: a leader, shorter crystals fanning from the same root, needles in the crack (LOD0). */
export function cluster(lod: Lod, c: Cluster, state: CrystalState, rng: Rng): Mesh {
  const out: Mesh[] = [];
  const grow = (
    h: number,
    r: number,
    spread: number,
    off: number,
    s: CrystalState,
    seed: Rng,
    deep = DEPTH,
  ): void => {
    const a = seed.range(0, Math.PI * 2);
    const lean = add(normalize(c.lean), [dmath.cos(a) * spread, dmath.sin(a) * spread, 0]);
    const seat = add(c.at, [dmath.cos(a) * off, dmath.sin(a) * off, 0]);
    // All of them come up from the leader's depth: the short roots of the others ended in the open crack.
    const at = add(seat, scale(normalize(lean), -(c.h - h) * ROOT * deep));
    out.push(place(crystal(lod, r, h, s, seed), { at, ...aim(lean) }));
  };
  grow(c.h, c.h * 0.115, 0.04, 0, state, rng.fork('leader'));
  for (let i = 1; i < c.n; i++) {
    const seed = rng.fork(`side_${i}`);
    const k = seed.range(0.42, 0.78);
    grow(
      c.h * k,
      c.h * k * seed.range(0.12, 0.16),
      0.42,
      c.h * 0.075,
      i === 1 && state === 'broken' ? 'broken' : state === 'whole' ? 'whole' : 'stub',
      seed,
    );
  }
  if (lod === 0 && c.needles !== false)
    for (let i = 0; i < 3; i++) {
      const seed = rng.fork(`needle_${i}`);
      grow(
        seed.range(0.55, 0.85),
        seed.range(0.035, 0.06),
        0.4,
        c.h * 0.11,
        // The crew that sheared the big ones took these with them.
        state === 'whole' ? 'whole' : 'stub',
        seed,
        0.3,
      );
    }
  return merge(out);
}
