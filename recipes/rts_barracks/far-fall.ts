// A fall of stones from afar (LOD2): the near heaps themselves, summed up. Where the near stones lie thick a
// low bank stands in their place, as high and in the tone they have there, and the largest of them stay as
// plain blocks standing out of it. So nothing moves at the switch, and no floor is swept.

import {
  boundsOf,
  box,
  dmath,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  type Rng,
  type Vec3,
} from '@developerz.ai/ts23d';
import { projectStripUV } from '../_lib/terrain/strip-inset.ts';
import { HALF_X, HALF_Y, PLINTH_OUT } from './plan.ts';
import { PRESS } from './timber.ts';
import type { Laid } from './wreck.ts';

/** How far from its middle a bank gathers stones (m). */
const REACH = 1.35;
const SIDES = 6;

/** Mean colour of a mesh, vertex by vertex. */
function tone(meshes: readonly Mesh[]): Vec3 {
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (const m of meshes)
    for (let i = 0; i < m.colors.length; i += 3, n++)
      for (const k of [0, 1, 2] as const) sum[k] += m.colors[i + k] ?? 0;
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

const shade = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
const near = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  dmath.hypot(a.x - b.x, a.y - b.y);

/** The thickest gathering of `stones`: those within reach of the one with most stone round it. */
function thickest(stones: readonly Laid[]): readonly Laid[] {
  let best: readonly Laid[] = [];
  let most = 0;
  for (const c of stones) {
    const group = stones.filter((s) => near(s, c) < REACH);
    const mass = group.reduce((n, s) => n + s.s * s.s, 0);
    if (mass > most) [best, most] = [group, mass];
  }
  return best;
}

/** One bank over a group of stones, its rim under the ground it lies on and never past the slab's edge. */
function bank(group: readonly Laid[], floor: number, rng: Rng): Mesh {
  const mass = group.reduce((n, s) => n + s.s * s.s, 0);
  const mean = (f: (s: Laid) => number): number =>
    group.reduce((n, s) => n + f(s) * s.s * s.s, 0) / mass;
  const [x, y] = [mean((s) => s.x), mean((s) => s.y)];
  const wide = (f: (s: Laid) => number): number => 1.9 * Math.sqrt(mean((s) => f(s) * f(s))) + 0.45;
  const [wx, wy] = [wide((s) => s.x - x), wide((s) => s.y - y)];
  // No wider than its stones fill: a few thrown far apart are no bank.
  const thin = Math.min(1, Math.sqrt((2 * mass) / (Math.PI * wx * wy)));
  const [rx, ry] = [wx * thin, wy * thin];
  // A cone is a third as high on the mean as at its tip; the stones on it make up the rest.
  const high = 1.25 * (mean((s) => s.top) - floor);
  // The gaps between near stones are dark: a bank without them wears their mean.
  const c = shade(tone(group.map((s) => s.mesh)), 0.86);
  const [mx, my] = [HALF_X + PLINTH_OUT - 0.08, HALF_Y + PLINTH_OUT - 0.08];
  const b = new MeshBuilder();
  const top = b.vertex({ p: [x, y, floor + high], n: [0, 0, 1], uv: [0, 0], color: c });
  const rim = Array.from({ length: SIDES }, (_, i) => {
    const a = ((i + rng.range(-0.25, 0.25)) / SIDES) * 2 * Math.PI;
    const k = rng.range(0.9, 1.25);
    const [px, py] = [x + dmath.cos(a) * rx * k, y + dmath.sin(a) * ry * k];
    const l = dmath.hypot(high, 1.2);
    return b.vertex({
      p: [
        floor > 0 ? Math.max(-mx, Math.min(mx, px)) : px,
        floor > 0 ? Math.max(-my, Math.min(my, py)) : py,
        floor - PRESS,
      ],
      n: [(dmath.cos(a) * high) / l, (dmath.sin(a) * high) / l, 1.2 / l],
      uv: [0, 0],
      color: shade(c, 0.72),
    });
  });
  rim.forEach((v, i) => {
    b.tri(top, v, rim[(i + 1) % SIDES] ?? v);
  });
  return projectStripUV(b.build(), 'concrete', 1);
}

/** A near stone as a plain block, from the ground up to its top: it has no underside to show. */
function block(s: Laid, floor: number, rng: Rng): Mesh {
  const { min, max } = boundsOf(s.mesh);
  const h = max[2] - (floor - PRESS);
  const m = box({
    size: [0.62 * (max[0] - min[0]), 0.62 * (max[1] - min[1]), h],
    at: [0, 0, 0],
    color: shade(tone([s.mesh]), rng.range(0.92, 1.12)),
    strip: 'concrete',
    omit: ['bottom'],
  });
  return place(m, { at: [s.x, s.y, floor - PRESS], yaw: rng.range(-0.5, 0.5) });
}

/** `laid`, the stones of a near fall on `floor`, as at most `banks` banks and `blocks` blocks. */
export function farFall(
  laid: readonly Laid[],
  floor: number,
  rng: Rng,
  banks: number,
  blocks: number,
): Mesh {
  const out: Mesh[] = [];
  let rest: readonly Laid[] = laid;
  for (let i = 0; i < banks && rest.length > 0; i++) {
    const group = thickest(rest);
    out.push(bank(group, floor, rng));
    rest = rest.filter((s) => !group.includes(s));
  }
  const chosen: Laid[] = [];
  for (const s of [...laid].sort((a, b) => b.s * b.top - a.s * a.top || a.x - b.x)) {
    if (chosen.length >= blocks) break;
    if (chosen.every((c) => near(c, s) > 1.1)) chosen.push(s);
  }
  out.push(...chosen.map((s) => block(s, floor, rng)));
  return merge(out);
}
