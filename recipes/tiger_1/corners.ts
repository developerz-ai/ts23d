// The Tiger's corners: the hull side plates that run on past the nose between the tracks,
// bored for the tow shackles, and the hinged mudguards front and rear as a shelf with a folded lip
// (Bundesarchiv 101I-277-0846-08 and 101I-299-1805-10: a thick folded edge, no posts on the glacis).

import {
  cylinder,
  type Lod,
  type Mesh,
  merge,
  planar,
  prism,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/** The 80 mm side plate ahead of the nose with its shackle, side `s` (+1 left). */
export function sidePlateNose(s: number, paint: Vec3, steel: Vec3): Mesh {
  const y = s * 0.96;
  return merge([
    translate(
      prism({
        profile: [
          [2.86, 0.62],
          [3.1, 0.62],
          [3.24, 0.76],
          [3.24, 0.92],
          [3.16, 1.15],
          [2.86, 1.15],
        ],
        depth: 0.08,
        plane: 'xz',
        color: paint,
      }),
      [0, y, 0],
    ),
    // Shackle: the pin through the eye, a cheek either side and the bow in front.
    cylinder({
      radius: 0.032,
      length: 0.17,
      segments: 10,
      axis: 'y',
      at: [3.13, y, 0.78],
      color: steel,
    }),
    ...[1, -1].map((k) =>
      translate(
        prism({
          profile: [
            [3.08, 0.74],
            [3.3, 0.66],
            [3.33, 0.71],
            [3.12, 0.84],
            [3.08, 0.82],
          ],
          depth: 0.03,
          plane: 'xz',
          color: steel,
        }),
        [0, y + k * 0.056, 0],
      ),
    ),
    cylinder({
      radius: 0.03,
      length: 0.142,
      segments: 8,
      axis: 'y',
      at: [3.305, y, 0.69],
      color: steel,
    }),
  ]);
}

/** Inner and outer edge of a mudguard, |y|. */
export const GUARD = { inner: 1.06, outer: 1.78 } as const;
const { inner: INNER, outer: OUTER } = GUARD;
const SHEET = 0.018;

/**
 * A mudguard on side `s`: folded sheet whose top follows `line` (hinge, brow, folded lip, foot),
 * running forward or back. Far, its shelf and its lip as two faces.
 */
function foldedGuard(line: readonly Vec2[], s: 1 | -1, lod: Lod, paint: Vec3): Mesh {
  const [hinge, brow, fold, foot] = line as [Vec2, Vec2, Vec2, Vec2];
  const ahead = foot[0] > hinge[0] ? 1 : -1;
  if (lod === 2) {
    // From the right of the run to its left, so the face looks up and outward at both ends.
    const [a, b] = s * ahead > 0 ? [INNER * s, OUTER * s] : [OUTER * s, INNER * s];
    const run = (from: Vec2, to: Vec2, doubleSided: boolean): Mesh =>
      planar({
        points: [
          [from[0], a, from[1]],
          [to[0], a, to[1]],
          [to[0], b, to[1]],
          [from[0], b, from[1]],
        ],
        color: paint,
        doubleSided,
      });
    return merge([run(hinge, fold, true), run(fold, foot, false)]);
  }
  const mid = (s * (INNER + OUTER)) / 2;
  const fold3 = [
    [hinge, brow, [0, -SHEET]],
    [brow, fold, [0, -SHEET]],
    [fold, foot, [-SHEET * ahead, 0]],
  ] as const;
  const parts = fold3.map(([from, to, drop]) =>
    translate(
      prism({
        profile: [
          from,
          to,
          [to[0] + drop[0], to[1] + drop[1]],
          [from[0] + drop[0], from[1] + drop[1]],
        ],
        depth: OUTER - INNER,
        plane: 'xz',
        color: paint,
      }),
      [0, mid, 0],
    ),
  );
  // The hinge the guard folds up on for rail transport.
  parts.push(
    cylinder({
      radius: 0.016,
      length: OUTER - INNER - 0.04,
      segments: lod === 0 ? 8 : 5,
      axis: 'y',
      at: [hinge[0] + 0.015 * ahead, mid, hinge[1] + 0.004],
      color: paint,
    }),
  );
  return merge(parts);
}

/** The top of a front guard over the pannier floor `z0`: hinge, brow, folded lip, foot. */
export const frontGuard = (z0: number): readonly Vec2[] => [
  [2.62, z0],
  [3.14, z0 - 0.045],
  [3.3, z0 - 0.12],
  [3.325, z0 - 0.21],
];

/** The four guards, hinged at the pannier floor `z0`: front pair on the brow, rear at the plate. */
export function mudguards(z0: number, lod: Lod, paint: Vec3): Mesh[] {
  const front = frontGuard(z0);
  // Hinge line tucked under the hull floor (welded to nothing, so no shared shell).
  const rear: readonly Vec2[] = [
    [-3.1, z0 - 0.003],
    [-3.32, z0 - 0.05],
    [-3.42, z0 - 0.11],
    [-3.44, z0 - 0.19],
  ];
  return ([1, -1] as const).flatMap((s) => [
    foldedGuard(front, s, lod, paint),
    foldedGuard(rear, s, lod, paint),
  ]);
}
