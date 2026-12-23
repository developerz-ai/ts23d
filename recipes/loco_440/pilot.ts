// Jupiter's pilot (cowcatcher), after the front photo: seven open bars a side, well apart, from
// the face of the buffer beam down and forward onto a V-shaped shoe a hand over the rails, a
// drawbar down the middle, a gold line with spear points on every bar. The gaps are what makes it
// a pilot: bars that converge or touch read as a blue sheet at any distance (`PILOT` is tested).

import {
  type BuildContext,
  beam,
  dmath,
  type Mesh,
  merge,
  planar,
  prism,
  translate,
  type Vec3,
} from '@developerz.ai/ts23d';
import { facePainted } from '../_lib/surface/face-paint.ts';
import { BEAM, BOILER_Z, BRASS, blended, bx, F, type Layout, pipe, RAIL_TOP } from './shared.ts';

/** Bars per side at each LOD, their width across the engine, and where the outermost stands. */
export const PILOT = {
  bars: [7, 7, 4],
  width: [0.052, 0.052, 0.07],
  inner: 0.17,
  outer: 1.05,
} as const;
/** The shoe: half width at its rear corners, thickness, height of its top over the rail. */
const SHOE = { half: 1.14, thick: 0.07, top: 0.17 } as const;

/** |y| of bar `i` of `n` where it meets the beam. */
const barY = (i: number, n: number): number =>
  PILOT.inner + ((PILOT.outer - PILOT.inner) * i) / (n - 1);

/** A gold line down a bar's face from `a` to `b`, `n` the face's normal, with its spear points. */
function lining(a: Vec3, b: Vec3, n: Vec3, near: boolean): Mesh[] {
  const l = dmath.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const d: Vec3 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
  const across: Vec3 = [
    n[1] * d[2] - n[2] * d[1],
    n[2] * d[0] - n[0] * d[2],
    n[0] * d[1] - n[1] * d[0],
  ];
  /** A point `t` metres down the line and `w` across it, 2 mm off the bar. */
  const at = (t: number, w: number): Vec3 => [
    a[0] + d[0] * t + across[0] * w + n[0] * 0.002,
    a[1] + d[1] * t + across[1] * w + n[1] * 0.002,
    a[2] + d[2] * t + across[2] * w + n[2] * 0.002,
  ];
  const face = (points: Vec3[]): Mesh => planar({ points, ...F.brass });
  const w = 0.007;
  const [t0, t1] = [0.05, l - 0.05];
  const out = [face([at(t0, w), at(t0, -w), at(t1, -w), at(t1, w)])];
  // Spear points: a short one at the top, a long one at the foot.
  if (near)
    for (const [t, up, down] of [
      [t0, 0.02, 0.03],
      [t1, 0.07, 0.035],
    ] as const)
      out.push(face([at(t - up, 0), at(t, -0.018), at(t + down, 0), at(t, 0.018)]));
  return out;
}

export function buildPilot(ctx: BuildContext, L: Layout): void {
  const { pilotTip: tip, smokeFront, lod } = L;
  const face = L.beamX + BEAM.front;
  const n = ctx.pick([...PILOT.bars] as [number, number, number]);
  const width = PILOT.width[lod] ?? 0.052;
  // Far, a bar has no lining on its front: the gold is in the blue of that face.
  const gilt = blended(F.blue, BRASS, 0.2).color;
  const zs = RAIL_TOP + SHOE.top;
  /** Middle of the shoe's plank at |y|: from its rear corners forward to the point. */
  const shoeX = (y: number): number =>
    tip - 0.16 - ((tip - 0.16 - face - 0.02) * Math.abs(y)) / SHOE.half;
  const half = 0.13;
  const m: Mesh[] = [
    translate(
      prism({
        profile: [
          [tip, 0],
          [shoeX(SHOE.half) + half, SHOE.half],
          [shoeX(SHOE.half) - half, SHOE.half],
          [shoeX(0) - half * 1.3, 0],
          [shoeX(SHOE.half) - half, -SHOE.half],
          [shoeX(SHOE.half) + half, -SHOE.half],
        ],
        depth: SHOE.thick,
        plane: 'xy',
        ...F.blue,
      }),
      [0, 0, zs - SHOE.thick / 2],
    ),
    // Drawbar down the middle, its eye in the shoe's point.
    beam({
      from: [face - 0.02, 0, BEAM.z1 - 0.06],
      to: [tip - 0.17, 0, zs + 0.02],
      width: 0.09,
      height: 0.11,
      up: [0, 1, 0],
      ...F.blue,
    }),
  ];
  for (const s of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const y = barY(i, n);
      const foot = y + 0.05;
      const from: Vec3 = [face + 0.01, s * y, BEAM.z1 - 0.05];
      const to: Vec3 = [shoeX(foot), s * foot, zs - 0.01];
      const bar = beam({ from, to, width: 0.08, height: width, up: [0, 1, 0], ...F.blue });
      if (lod === 2) {
        m.push(facePainted(bar, (_t, [v]) => ((bar.normals[v * 3] ?? 0) > 0.5 ? gilt : undefined)));
        continue;
      }
      m.push(bar);
      // The bar's front face: square to it, in the plane it slopes in.
      const l = dmath.hypot(to[0] - from[0], to[2] - from[2]);
      const nrm: Vec3 = [(from[2] - to[2]) / l, 0, (to[0] - from[0]) / l];
      const on = (p: Vec3): Vec3 => [p[0] + nrm[0] * 0.04, p[1], p[2] + nrm[2] * 0.04];
      m.push(...lining(on(from), on(to), nrm, lod === 0));
    }
    // Braces from the smokebox down onto the buffer beam.
    if (lod < 2)
      m.push(
        ...pipe(
          [
            [smokeFront - 0.1, s * 0.56, BOILER_Z - 0.36],
            [L.beamX - 0.1, s * 0.6, BEAM.z1 - 0.01],
          ],
          0.05,
          F.black,
          lod === 0 ? 8 : 6,
        ),
      );
  }
  if (lod < 2)
    // Coupler pocket at the drawbar's foot.
    m.push(bx(tip - 0.24, tip - 0.08, -0.075, 0.075, zs - 0.01, zs + 0.13, F.blue));
  ctx.part('pilot', merge(m), { parent: 'locomotive' });
}
