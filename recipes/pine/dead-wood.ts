// What is left of the pine's lower limbs: knots, and two dead ones that still hang on. LOD0 and LOD1.

import {
  dmath,
  type Lod,
  type Mesh,
  merge,
  type Rng,
  scale,
  type Vec3,
} from '@developerz.ai/ts23d';
import { barkTube } from '../_lib/trees/bark.ts';
import { limbLine } from '../_lib/trees/skeleton.ts';
import type { Plan } from './tree.ts';

/**
 * Dead wood on the clear bole. An old pine sheds its lower limbs: most have snapped to a thick, blunt
 * knot a hand or two long; two that still hang on droop, turn up at the end and keep a few twigs.
 */
export function deadWood(plan: Plan, lod: Lod, rng: Rng): Mesh {
  const bones = (plan.tree.limbs()[0] ?? []).slice(5, plan.fork);
  const at = (k: number): { p: Vec3; r: number } =>
    plan.tree.nodes[bones[k % bones.length] ?? 0] ?? { p: [0, 0, 8], r: 0.3 };
  const limb = (path: readonly Vec3[], radii: readonly number[], blunt: boolean): Mesh =>
    barkTube({
      path,
      radii,
      sides: lod === 0 ? 5 : 3,
      strip: 'wood_weathered',
      color: (p) => scale([0.8, 0.76, 0.7], 0.75 + 0.25 * Math.min(1, dmath.hypot(p[0], p[1]))),
      u: 'along',
      caps: blunt ? 'both' : 'start',
    });
  const out: Mesh[] = [];
  for (let k = 0; k < 6; k++) {
    const n = at(k);
    const r = rng.fork(`knot_${k}`);
    const thick = r.range(0.045, 0.075);
    const way = { yaw: 40 + k * 137.5, slope: r.range(-8, 25), rise: 0, steps: 2, crook: 6 };
    const line = limbLine({ from: n.p, ...way, metres: n.r + r.range(0.1, 0.26) }, r);
    out.push(limb([n.p, ...line], [thick * 1.5, thick * 1.1, thick], true));
  }
  for (const [k, yaw] of [
    [2, 235],
    [5, 20],
  ] as const) {
    const n = at(k);
    const r = rng.fork(`limb_${k}`);
    const metres = n.r + r.range(1.5, 1.9);
    const line = limbLine({ from: n.p, yaw, slope: -16, rise: 34, metres, steps: 6, crook: 16 }, r);
    const path = [n.p, ...line];
    out.push(
      limb(
        path,
        path.map((_, i) => 0.062 * (1 - i / (path.length - 1))),
        false,
      ),
    );
    for (const [j, hand] of [
      [3, 1],
      [4, -1],
      [5, 1],
    ] as const) {
      const from = path[j] ?? n.p;
      const twig = limbLine(
        {
          from,
          yaw: yaw + hand * 55,
          slope: 5,
          rise: 25,
          metres: 0.7 - 0.08 * j,
          steps: 3,
          crook: 18,
        },
        r,
      );
      out.push(limb([from, ...twig], [0.022, 0.016, 0.01, 0], false));
    }
  }
  return merge(out);
}
