// The crown as leaf masses: ellipsoids the recipe places where the photos show clumps of foliage, with
// sky between them. They drive all of it: buds for the wood to grow to (skeleton.ts), the side every
// leaf card faces, how deep in the shade it sits, and the far LOD's cards (one mass, one clump), so the
// outline and the colour hold from LOD0 to LOD2.

import {
  add,
  dmath,
  dot,
  length,
  normalize,
  type Rng,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface Mass {
  readonly c: Vec3;
  /** Half extents, metres. */
  readonly r: Vec3;
}

const inMass = (m: Mass, p: Vec3): Vec3 => {
  const d = sub(p, m.c);
  return [d[0] / m.r[0], d[1] / m.r[1], d[2] / m.r[2]];
};

/** The mass a point belongs to and how far out it lies there (1 = on its surface). */
export function massOf(masses: readonly Mass[], p: Vec3): { mass: number; depth: number } {
  let [mass, depth] = [0, Infinity];
  masses.forEach((m, k) => {
    const d = length(inMass(m, p));
    if (d < depth) [mass, depth] = [k, d];
  });
  return { mass, depth };
}

/**
 * Bud points in the outer part of every mass, about one per `area` m² of its surface. Buds deep
 * inside a neighbouring mass are dropped: a crown is leafy on the outside and bare wood within.
 */
export function buds(masses: readonly Mass[], area: number, rng: Rng): Vec3[] {
  const out: Vec3[] = [];
  masses.forEach((m, k) => {
    const [a, b, c] = m.r;
    // Surface of an ellipsoid (Thomsen's formula, within 1.1 %).
    const e = 1.6075;
    const pair = (x: number, y: number): number => dmath.pow(x * y, e);
    const surface = 4 * Math.PI * dmath.pow((pair(a, b) + pair(a, c) + pair(b, c)) / 3, 1 / e);
    const count = Math.max(1, Math.round(surface / area));
    const turn = rng.next();
    for (let i = 0; i < count; i++) {
      // A Fibonacci sphere, jittered: even cover without a visible lattice.
      const z = 1 - (2 * (i + 0.5)) / count;
      const yaw = 2 * Math.PI * ((i * 0.618033988749895 + turn) % 1) + rng.range(-0.3, 0.3);
      const ring = Math.sqrt(1 - z * z);
      const out1 = rng.range(0.62, 0.95);
      const p = add(m.c, [
        a * out1 * ring * dmath.cos(yaw),
        b * out1 * ring * dmath.sin(yaw),
        c * out1 * z,
      ]);
      const buried = masses.some((q, j) => j !== k && length(inMass(q, p)) < 0.7);
      if (!buried) out.push(p);
    }
  });
  return out;
}

export interface CrownLight {
  /** Tint of leaves in full light, and of those deep in the crown. */
  readonly sunny: Vec3;
  readonly shady: Vec3;
  /** Heart of the crown and its reach, for how far in a leaf sits. */
  readonly heart: Vec3;
  readonly reach: Vec3;
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => add(scale(a, 1 - t), scale(b, t));
const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Which way foliage at `p` faces: out of its own mass, out of the crown, and to the sky. */
export function outward(masses: readonly Mass[], light: CrownLight, p: Vec3): Vec3 {
  const m = masses[massOf(masses, p).mass];
  const own = m ? normalize(inMass(m, p)) : ([0, 0, 1] as const);
  const whole = normalize(inMass({ c: light.heart, r: light.reach }, p));
  return normalize(add(add(scale(own, 0.65), scale(whole, 0.45)), [0, 0, 0.35]));
}

/** Tint at `p`: lit on the top of each mass and the rim of the crown, dark below and within. */
export function lightAt(masses: readonly Mass[], light: CrownLight, p: Vec3): Vec3 {
  const { mass, depth } = massOf(masses, p);
  const m = masses[mass];
  const up = m ? inMass(m, p)[2] : 0;
  const rim = length(inMass({ c: light.heart, r: light.reach }, p));
  const t = smooth(0.5 + 0.5 * up) * (0.35 + 0.65 * smooth((rim - 0.25) / 0.6));
  return mix(light.shady, light.sunny, t * (0.6 + 0.4 * smooth(depth)));
}

/** Any unit vector square to `d`, turned by `turn` radians about it. */
export function squareTo(d: Vec3, turn: number): Vec3 {
  const ref: Vec3 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const k = dot(ref, d);
  const a = normalize(sub(ref, scale(d, k)));
  const b: Vec3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  return add(scale(a, dmath.cos(turn)), scale(b, dmath.sin(turn)));
}
