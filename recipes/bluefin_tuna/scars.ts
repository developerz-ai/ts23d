// What the sea did to the skin, on the side the picture shows: one healed tear of a hook line and the fine
// scratches of a net, thin pale strips that lie on the flank. (In the skin's own colours, a vertex a hand's
// breadth from the next, they were three blurred blots.)

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cross, norm, sub } from '../_lib/body-plan-kit.ts';
import { COLOUR } from './colour.ts';
import { SKIN } from './material.ts';
import { type Lod, trunkPoint } from './shape.ts';

/** Over the skin, m. */
const PROUD = 0.0009;

/** From one place on the trunk to another (share of the length, angle from the back), bowed by `bow` across,
 * `wide` metres at its middle. */
const MARKS: readonly {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly bow: number;
  readonly wide: number;
  readonly pale: number;
}[] = [
  { from: [0.435, 1.02], to: [0.545, 1.42], bow: 0.06, wide: 0.0065, pale: 0.5 },
  { from: [0.6, 1.2], to: [0.672, 1.47], bow: 0.05, wide: 0.0026, pale: 0.38 },
  { from: [0.612, 1.16], to: [0.69, 1.43], bow: 0.04, wide: 0.0022, pale: 0.3 },
  { from: [0.628, 1.15], to: [0.676, 1.31], bow: 0.03, wide: 0.002, pale: 0.34 },
  { from: [0.335, 1.75], to: [0.392, 1.62], bow: -0.04, wide: 0.0024, pale: 0.4 },
];

/** The marks on the −Y flank; none once they are finer than a pixel. */
export function scars(lod: Lod): Mesh[] {
  if (lod === 2) return [];
  const steps = lod === 0 ? 14 : 6;
  const rect = stripRect(SKIN);
  return MARKS.slice(0, lod === 0 ? undefined : 1).map(({ from, to, bow, wide, pale }) => {
    const on = (k: number): Vec3 => {
      const t = from[0] + (to[0] - from[0]) * k;
      const a = from[1] + (to[1] - from[1]) * k + bow * dmath.sin(k * Math.PI);
      return trunkPoint(t, 2 * Math.PI - a, lod);
    };
    const b = new MeshBuilder();
    let last: readonly [number, number] | undefined;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const p = on(k);
      const along = norm(sub(on(Math.min(1, k + 0.02)), on(Math.max(0, k - 0.02))));
      const n = norm([0, p[1], (p[2] - 0.62) * 0.9]);
      const across = norm(cross(n, along));
      // It starts and ends in a point, and is ragged between.
      const w =
        (wide / 2) *
        dmath.sin(Math.PI * (0.02 + 0.96 * k)) *
        (0.75 + 0.3 * dmath.sin(k * 23) + 0.25 * dmath.sin(k * 61));
      const color: Vec3 = [0, 1, 2].map(
        (c) => (COLOUR.steel[c] ?? 0) * (1 - pale) + (COLOUR.scratch[c] ?? 0) * pale,
      ) as [number, number, number];
      const [l, r] = [1, -1].map((s) =>
        b.vertex({
          p: [0, 1, 2].map((c) => (p[c] ?? 0) + (n[c] ?? 0) * PROUD + (across[c] ?? 0) * s * w) as [
            number,
            number,
            number,
          ],
          n,
          uv: [rect.u0 + 0.4 * k * (rect.u1 - rect.u0), rect.v0 + 0.375 * (rect.v1 - rect.v0)],
          color,
        }),
      ) as [number, number];
      if (last) b.quad(last[1], r, l, last[0]);
      last = [l, r];
    }
    return mappedOnto(b.build(), SKIN);
  });
}
