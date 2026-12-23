// Where the Warden's kit is used up: the knee cops and shin guards he kneels on, the cuffs that knock
// against the carbine and the rim of a hatch, the points of his elbows. And the sleeve's crease in the
// bend of the arm, which holds the dirt.

import {
  hex,
  type Lod,
  length,
  type Mesh,
  type Rng,
  sub,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import type { Kit } from '../_lib/rts/finish.ts';
import { between } from '../_lib/rts/limb.ts';
import { rubbed } from './rubs.ts';

/** The dark core of a plate under its pale skin. */
const CORE: Vec3 = hex('#4d463d');

/** Bone under the team paint. */
const BARE: Vec3 = [0.4, 0.35, 0.27];

/** Vertex colours moved toward `color` by `how(p)`, 0..1. */
function toned(m: Mesh, color: Vec3, how: (p: Vec3) => number): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < colors.length; i += 3) {
    const k = how([m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0]);
    for (let c = 0; c < 3; c++)
      colors[i + c] = (colors[i + c] ?? 0) * (1 - k) + (color[c] ?? 0) * k;
  }
  return { ...m, colors };
}

export function scuffs(kit: Kit, lod: Lod, p: FigurePoints, rng: Rng): void {
  const near = lod === 0;
  // The team plates are knocked along their rims: many small chips, thicker on the outside and at the
  // corners, and the middle of each plate whole. (Chips by noise were three big patches like a map.)
  if (near) {
    const knocked = valueNoise(rng.fork('knocks'), { scale: 0.035, octaves: 2 });
    // Rounded caps have no edge as sharp as the flap's box: there the lower rims count too.
    for (const [of, turn, step] of [
      [/^pack_flap$/, 52, 0.021],
      [/^pauldron_[lr]$/, 38, 0.024],
    ] as const)
      kit.post(
        (n) => of.test(n),
        (m) =>
          rubbed(m, rng.fork(`rims_${turn}`), {
            // Not the edges turned to the body or the ground, which nothing knocks.
            use: (q, _along, out) =>
              out[2] < -0.45 || (Math.abs(q[1]) > 0.12 && out[1] * q[1] < -0.02)
                ? 0
                : Math.max(0, 0.6 + 0.9 * knocked(q)),
            color: BARE,
            depth: 0.013,
            step,
            turn: [turn, 180],
          }),
      );
  }
  for (const k of ['l', 'r'] as const) {
    const arm = p.arms[k];
    if (near) {
      const own = rng.fork(k);
      // The keel, most where the knee meets the ground and thinning down the shin.
      const knee = p.legs[k].knee;
      kit.post(
        (n) => n === `greave_${k}`,
        (m) =>
          rubbed(m, own.fork('keel'), {
            use: (q, along, out) => {
              if (Math.abs(along[2]) < 0.7 || out[0] < 0.92) return 0;
              const below = knee[2] - q[2];
              return below < 0 ? 1 + below / 0.07 : Math.max(0.25, 1 - below / 0.2);
            },
            color: CORE,
            depth: 0.042,
            step: 0.011,
            turn: [20, 90],
          }),
      );
      // The mouth of the cuff, on the side that rides on the carbine or a hatch's rim.
      kit.post(
        (n) => n === `gauntlet_${k}`,
        (m) =>
          rubbed(m, own.fork('cuff'), {
            use: (q) => 1 - length(sub(q, arm.wrist)) / 0.13,
            color: CORE,
            depth: 0.02,
            step: 0.034,
            turn: [40, 180],
          }),
      );
    }
    // The point of the elbow, and the crease on its other side.
    const mid = between(arm.shoulder, arm.wrist, 0.5);
    const out = sub(arm.elbow, mid);
    const l = length(out) || 1;
    const way: Vec3 = [out[0] / l, out[1] / l, out[2] / l];
    const beyond = (q: Vec3): number =>
      (q[0] - arm.elbow[0]) * way[0] +
      (q[1] - arm.elbow[1]) * way[1] +
      (q[2] - arm.elbow[2]) * way[2];
    kit.post(
      (n) => n === `elbow_${k}`,
      (m) => toned(m, CORE, (q) => 0.85 * Math.max(0, Math.min(1, (beyond(q) - 0.064) / 0.008))),
    );
    kit.post(
      (n) => n === `arm_${k}_upper` || n === `arm_${k}_fore`,
      (m) =>
        toned(m, [0.012, 0.012, 0.008], (q) => {
          const d = length(sub(q, arm.elbow));
          return beyond(q) < 0 ? 0.75 * Math.max(0, 1 - d / 0.085) : 0;
        }),
    );
  }
}
