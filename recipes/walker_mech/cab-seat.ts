// Inside the cab: suspension seat, armrests with a stick each, two pedals, a screen on the front post and
// the box of relays behind. Seen through glass, so blocks with eased edges are enough.

import { type Mesh, merge, place, type Vec3 } from '@developerz.ai/ts23d';
import { hose } from './fittings.ts';
import { block, COLOR, plate, turned } from './kit.ts';

/** Where the operator's hips are. */
export const SEAT: Vec3 = [0.94, 0, 2.27];

/** Near LODs only: from far away the cab is one dark block. */
export function interior(lod: 0 | 1): Mesh {
  const dark = { color: COLOR.dark, lod };
  const cloth = { color: [0.06, 0.062, 0.068] as Vec3, lod, bevel: 0.03 };
  const [x, , z] = SEAT;
  const cushion = block([0.46, 0.46, 0.11], [x, 0, z - 0.06], cloth);
  // Nearly upright: the rear window is right behind it.
  const back = place(block([0.11, 0.44, 0.6], [0, 0, 0.3], cloth), {
    pitch: -0.05,
    at: [x - 0.17, 0, z - 0.02],
  });
  const head = [
    place(block([0.08, 0.26, 0.17], [0, 0, 0], cloth), {
      pitch: -0.05,
      at: [x - 0.206, 0, z + 0.7],
    }),
    ...[0.07, -0.07].map((y) => block([0.018, 0.018, 0.2], [x - 0.202, y, z + 0.6], dark)),
  ];
  const base = [
    block([0.36, 0.36, 0.05], [x - 0.01, 0, z - 0.14], dark),
    ...[0.09, 0.15, 0.21].map((d) => block([0.3, 0.3, 0.035], [x - 0.01, 0, z - 0.11 - d], dark)),
  ];
  const arms = [1, -1].flatMap((s) => [
    block([0.34, 0.085, 0.05], [x + 0.03, s * 0.29, z + 0.16], cloth),
    block([0.06, 0.05, 0.22], [x - 0.1, s * 0.29, z + 0.04], dark),
    block([0.12, 0.1, 0.07], [x + 0.25, s * 0.29, z + 0.16], dark),
    ...hose(
      [
        [x + 0.26, s * 0.29, z + 0.19],
        [x + 0.27, s * 0.29, z + 0.25],
        [x + 0.285, s * 0.285, z + 0.31],
      ],
      0.013,
      lod,
    ),
    turned(
      [
        [0.018, z + 0.29],
        [0.026, z + 0.33],
        [0.024, z + 0.38],
        [0.012, z + 0.4],
      ],
      [x + 0.287, s * 0.285, 0],
      { ...dark, axis: 'z', segments: [12, 6, 4] },
    ),
  ]);
  const pedals = [0.12, -0.12].map((y) =>
    place(block([0.2, 0.1, 0.015], [0, 0, 0], { color: COLOR.steel, lod }), {
      pitch: -0.55,
      at: [1.3, y, 1.93],
    }),
  );
  const screen = [
    place(block([0.03, 0.24, 0.17], [0, 0, 0], dark), {
      yaw: 0.45,
      pitch: -0.2,
      at: [1.4, -0.33, 2.62],
    }),
    ...hose(
      [
        [1.585, -0.37, 2.31],
        [1.5, -0.35, 2.46],
        [1.41, -0.34, 2.6],
      ],
      0.013,
      lod,
      { pipe: true },
    ),
  ];
  const locker = block([0.13, 0.7, 0.4], [0.76, 0, 2.06], dark);
  const console = plate({
    ...dark,
    y: -0.4,
    thick: 0.1,
    outline: [
      [0.78, 1.86, 0],
      [1.22, 1.86, 0],
      [1.2, 2.36, 0.04],
      [0.78, 2.4, 0.04],
    ],
  });
  return merge([cushion, back, ...head, ...base, ...arms, ...pedals, ...screen, locker, console]);
}
