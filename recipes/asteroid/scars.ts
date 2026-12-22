// Scars: flat faces where shards came away, lapping over the whole body like the flakes off a flint,
// each its own way off the skin's slope. Between their edges the rock is plane, so that it reads as
// broken in the middle of the body too and not only in its outline.

import { dmath, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { along, dot, norm, step, type V } from './vec.ts';

/** How many cover the body: each point of the skin lies under two or three. */
const COUNT = 80;
/** Lean off the skin's slope (per axis, as a share of the normal) and depth under it, m. */
const TILT = 0.3;
const DEPTH = [0.05, 0.35] as const;
/** Radius of a scar as a share of the body's mean half-extent. */
const SPAN = [0.42, 0.6] as const;

/** A far mesh has a cell of a metre and a half: lapping scars average out to a smooth lump. It keeps one
 * in so many, wider and deeper, so that each is a plane of several triangles that bites the outline. */
const FAR_EACH = 3;
const FAR_WIDER = 1.15;
const FAR_DEEPER = 2.2;

/** From here to its radius a scar fades out altogether, as a share of that. */
const EDGE = 0.93;

export interface Scar {
  readonly at: V;
  /** Out of the face. */
  readonly m: V;
  readonly r: number;
}

/** Flat faces spread evenly over the lump: a little under its skin, tilted off its slope. */
export function scarsOn(
  rng: Rng,
  surface: (dir: Vec3) => V,
  slope: (p: Vec3) => V,
  size: V,
  far: boolean,
): Scar[] {
  const reach = dmath.pow(size[0] * size[1] * size[2], 1 / 3);
  const all = Array.from({ length: COUNT }, (_, i): Scar => {
    // A Fibonacci sphere, jittered.
    const z = 1 - (2 * (i + 0.5)) / COUNT;
    const yaw = 2.399963 * i + rng.range(-0.4, 0.4);
    const flat = Math.sqrt(1 - z * z);
    const skin = surface([dmath.cos(yaw) * flat, dmath.sin(yaw) * flat, z + rng.range(-0.1, 0.1)]);
    const n = slope(skin);
    const m = norm([
      n[0] + rng.range(-TILT, TILT),
      n[1] + rng.range(-TILT, TILT),
      n[2] + rng.range(-TILT, TILT),
    ]);
    return {
      at: along(skin, n, -rng.range(DEPTH[0], DEPTH[1]) * (far ? FAR_DEEPER : 1)),
      m,
      r: reach * rng.range(SPAN[0], SPAN[1]) * (far ? FAR_WIDER : 1),
    };
  });
  return far ? all.filter((_, i) => i % FAR_EACH === 0) : all;
}

/** The skin's distance `d` at `p`, cut back to the scars it lies under. */
export function scarred(scars: readonly Scar[], p: Vec3, d: number): number {
  let cut = d;
  for (const c of scars) {
    const q: V = [p[0] - c.at[0], p[1] - c.at[1], p[2] - c.at[2]];
    const far = dot(q, q);
    if (far > c.r * c.r) continue;
    // A shard's own size: past it the plane lets go of the skin, and at its very edge of whatever still
    // stands over it, so that the field runs on without a step.
    const u = Math.sqrt(far) / c.r;
    const flat = dot(q, c.m) - 0.9 * step(0.55, 1, u);
    if (flat > cut) cut += (flat - cut) * (1 - step(EDGE, 1, u));
  }
  return cut;
}
