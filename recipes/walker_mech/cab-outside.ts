// What is bolted to the outside of the cab: branch guard, steps, handrail, work lamps, mirrors, wiper,
// unit number and the beacon mast that makes the machine four metres tall.

import { type Mesh, MeshBuilder, merge, place, text, type Vec3 } from '@developerz.ai/ts23d';
import { bolts, hose } from './fittings.ts';
import { block, COLOR, coat, turned } from './kit.ts';
import { CHECKER } from './materials.ts';
import { type Lod, STEPS } from './plan.ts';

/** Bars over the roof: what falls from a tree stops here. */
export function roofGuard(lod: Lod): Mesh[] {
  const frame = { color: COLOR.frame, lod };
  const z = 3.43;
  const long = [0.46, -0.46].map((y) => block([0.92, 0.045, 0.045], [1.05, y, z], frame));
  const n = lod === 0 ? 8 : 4;
  const bars = Array.from({ length: n }, (_, i) =>
    block([0.03, 0.9, 0.03], [0.62 + ((i + 0.5) / n) * 0.86, 0, z + 0.002], frame),
  );
  const feet = [0.66, 1.42].flatMap((x) =>
    [0.46, -0.46].map((y) => block([0.05, 0.05, 0.07], [x, y, 3.385], frame)),
  );
  return [...long, ...bars, ...feet];
}

/** Steps, handrails, lamps, mirrors, wiper, number, beacon mast. */
export function outside(half: number, skin: number, lod: Lod): Mesh[] {
  const frame = { color: COLOR.frame, lod };
  const steps = STEPS.flatMap((z) => [
    block([0.42, 0.17, 0.02], [0.98, half + 0.045, z], {
      ...frame,
      board: CHECKER,
      spread: lod + 1,
      color: COLOR.steel,
    }),
  ]);
  const stringers = [0.78, 1.18].flatMap((x) =>
    hose(
      [
        [x, half + 0.045, STEPS[0] - 0.01],
        [x, half + 0.045, 1.74],
        [x, half - 0.02, 1.81],
      ],
      0.016,
      lod,
      { pipe: true },
    ),
  );
  const rails = [
    ...hose(
      [
        [0.655, half, 2.2],
        [0.655, half + 0.075, 2.2],
        [0.655, half + 0.075, 3.05],
        [0.655, half, 3.05],
      ],
      0.013,
      lod,
      { pipe: true },
    ),
  ];
  const lamps = LAMPS.map((at) => can(at, lod));
  const mirrors = [1, -1].flatMap((s) => [
    ...hose(
      [
        [1.46, s * half, 2.95],
        [1.6, s * (half + 0.16), 2.99],
        [1.6, s * (half + 0.17), 2.9],
      ],
      0.013,
      lod,
      { pipe: true },
    ),
    block([0.035, 0.15, 0.26], [1.6, s * (half + 0.17), 2.78], {
      ...frame,
      color: COLOR.dark,
      bevel: 0.01,
    }),
    coat(quad([1.581, s * (half + 0.17), 2.78], [0, -0.062, 0], [0, 0, 0.115]), {
      color: [0.75, 0.8, 0.84],
      lod: 1,
    }),
  ]);
  const wiper =
    lod === 0
      ? hose(
          [
            [1.6, 0.02, 2.31],
            [1.568, -0.1, 2.68],
            [1.52, -0.19, 2.93],
          ],
          0.006,
          lod,
        )
      : [];
  const mast = [
    turned(
      [
        [0.03, 3.36],
        [0.022, 3.4],
        [0.016, 3.42],
        [0.016, 3.84],
      ],
      [0.72, -0.4, 0],
      { ...frame, axis: 'z', segments: [12, 6, 4] },
    ),
    turned(
      [
        [0.05, 3.84],
        [0.05, 3.86],
        [0.044, 3.87],
        [0.044, 3.96],
        [0.03, 3.99],
        [0.012, 4.0],
      ],
      [0.72, -0.4, 0],
      { color: [1, 0.32, 0.02], lod, axis: 'z', segments: [16, 8, 5] },
    ),
  ];
  const number =
    lod === 0
      ? [
          coat(
            text('W7', {
              origin: [1.0, -half - skin / 2, 2.245],
              along: [1, 0, 0],
              height: 0.09,
              font: 'sans',
              align: 'centre',
              weight: 0.17,
              segments: 1,
              color: [1, 1, 1],
            }),
            { color: COLOR.cream, lod: 1 },
          ),
        ]
      : [];
  const seams = bolts(
    lod === 0 ? [1.9, 2.32, 2.7, 3.1].map((z): Vec3 => [0.67, -half - skin / 2, z]) : [],
    0.018,
    '-y',
    { lod },
  );
  return [
    ...steps,
    ...stringers,
    ...rails,
    ...lamps,
    ...mirrors,
    ...wiper,
    ...mast,
    ...number,
    ...seams,
  ];
}

/** A flat quad about `c` with half sides `u` and `v`; faces u × v. */
function quad(c: Vec3, u: Vec3, v: Vec3): Mesh {
  const b = new MeshBuilder();
  const at = (s: number, t: number): number =>
    b.vertex({
      p: [c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t, c[2] + u[2] * s + v[2] * t],
      n: [0, 0, 1],
      uv: [0, 0],
      color: [1, 1, 1],
    });
  b.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1));
  return b.build();
}

/** Work lamps on the roof's edge and under the sill, looking forward and a little down. */
const LAMPS: readonly Vec3[] = [
  [1.5, 0.36, 3.42],
  [1.5, -0.36, 3.42],
  [1.5, 0.14, 3.42],
  [1.5, -0.14, 3.42],
  [1.36, 0.36, 1.76],
  [1.36, -0.36, 1.76],
];
export const LAMP_AT = LAMPS.slice(0, 2);
const DOWN = 0.22;

const can = (at: Vec3, lod: Lod): Mesh =>
  place(
    turned(
      [
        [0.03, -0.07],
        [0.056, -0.03],
        [0.06, 0],
        [0.06, 0.012],
        [0.05, 0.014],
      ],
      [0, 0, 0],
      { color: COLOR.dark, lod, axis: 'x', segments: [18, 8, 6] },
    ),
    { pitch: DOWN, at },
  );

/** The lit lenses, a part of their own so they can glow. */
export const lenses = (lod: Lod): Mesh =>
  merge(
    LAMPS.map((at) =>
      place(
        turned(
          [
            [0.05, 0.01],
            [0.046, 0.0165],
            [0.02, 0.02],
          ],
          [0, 0, 0],
          { color: [1, 0.95, 0.82], lod, axis: 'x', segments: [18, 8, 6] },
        ),
        { pitch: DOWN, at },
      ),
    ),
  );
