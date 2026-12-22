// Oil for the leg: pairs of hoses down the outside of thigh and shin, each between two unions bolted to
// the plate. They never cross a joint: the oil goes through the pins, which are swivels.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { bolts, hose } from './fittings.ts';
import { block, COLOR } from './kit.ts';
import type { Lod } from './plan.ts';

/** A pair of hoses on the outer face at Y = `face` through [x, z] points, first and last a union. */
function pair(points: readonly (readonly [number, number])[], face: number, lod: Lod): Mesh[] {
  // Far off there are no unions to hold them: they lie on the plate itself.
  const y = face + (lod === 0 ? 0.017 : 0.009);
  const gap = 0.034;
  const lines = [-gap / 2, gap / 2].flatMap((d) =>
    hose(
      points.map(([x, z]): Vec3 => [x + d, y, z]),
      0.0132,
      lod,
    ),
  );
  if (lod > 0) return lines;
  const [first, last] = [points[0] ?? [0, 0], points.at(-1) ?? [0, 0]];
  const unions = [first, last].flatMap(([x, z]) => [
    block([0.098, 0.042, 0.046], [x, face + 0.019, z], { color: COLOR.frame, lod, bevel: 0.006 }),
    ...bolts([[x, face + 0.04, z]], 0.02, 'y', { lod }),
  ]);
  const [a, b] = [points[1] ?? first, points[2] ?? last];
  const clamp: Vec3 = [(a[0] + b[0]) / 2, face + 0.018, (a[1] + b[1]) / 2];
  return [
    ...lines,
    ...unions,
    block([0.094, 0.036, 0.022], clamp, { color: COLOR.dark, lod, bevel: 0.004 }),
    ...bolts([[clamp[0], face + 0.036, clamp[2]]], 0.014, 'y', { lod }),
  ];
}

export const thighLines = (face: number, lod: Lod): Mesh[] =>
  pair(
    [
      [0.0, -0.24],
      [0.0, -0.32],
      [-0.03, -0.46],
      [-0.03, -0.55],
    ],
    face,
    lod,
  );

export const shinLines = (face: number, lod: Lod): Mesh[] =>
  pair(
    [
      [-0.02, -0.17],
      [-0.03, -0.26],
      [-0.02, -0.44],
      [0.0, -0.57],
    ],
    face,
    lod,
  );
