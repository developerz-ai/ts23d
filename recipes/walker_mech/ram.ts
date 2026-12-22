// A hydraulic cylinder between two pins: barrel with a clevis eye and a gland nut, chrome rod with its own
// eye. Barrel along +X from the origin, rod from its eye back towards the barrel, so the two nodes
// only ever turn and slide.

import { dmath, lathe, type Mesh, merge, place, type Vec2 } from '@developerz.ai/ts23d';
import { hose } from './fittings.ts';
import { block, COLOR, coat, turned } from './kit.ts';
import { sleeve } from './leg.ts';
import type { Lod, Ram } from './plan.ts';

/** Half width of the eyes along the pin. */
export const EYE = 0.045;

const along = (profile: readonly Vec2[], segments: number): Mesh =>
  lathe({ profile, segments, axis: 'x', caps: true, color: [1, 1, 1] });

const eye = (r: number, lod: Lod): Mesh[] => [
  turned(
    [
      [r, -EYE],
      [r, EYE],
    ],
    [0, 0, 0],
    { color: COLOR.frame, lod, segments: [22, 10, 6] },
  ),
  ...(lod === 0 ? [sleeve([0, 0, 0], r * 0.62, EYE + 0.006, lod)] : []),
];

/** The barrel, eye at the origin, open end `barrel` metres along +X. */
export function barrel(r: Ram, lod: Lod): Mesh {
  const { bore, barrel: long } = r;
  const from = bore * 0.95;
  const profile: Vec2[] =
    lod === 0
      ? [
          [bore * 0.8, from],
          [bore, from + 0.012],
          [bore, long - bore * 0.95],
          [bore * 1.16, long - bore * 0.9],
          [bore * 1.16, long - 0.008],
          [bore * 1.08, long],
        ]
      : [
          [bore, from],
          [bore, long],
        ];
  const tube = coat(along(profile, ([24, 10, 6] as const)[lod]), { color: COLOR.dark, lod });
  const neck = block([from + 0.02, EYE * 1.7, bore * 1.5], [from / 2 + 0.01, 0, 0], {
    color: COLOR.dark,
    lod,
  });
  const top = -bore * 0.72;
  const pipes = [
    // The pipe that feeds the rod side, clipped along the barrel.
    ...hose(
      [
        [from + 0.05, top * 0.6, bore * 0.9],
        [from + 0.05, top, bore * 1.25],
        [long * 0.5, top, bore * 1.25],
        [long - bore * 0.75, top, bore * 1.25],
        [long - bore * 0.75, top * 0.6, bore * 0.9],
      ],
      0.0095,
      lod,
      { pipe: true },
    ),
  ];
  const ports =
    lod === 0
      ? [from + 0.05, long - bore * 0.75].map((x) =>
          block([0.04, 0.036, 0.034], [x, top * 0.75, bore * 1.0], {
            color: COLOR.frame,
            lod,
            bevel: 0.004,
          }),
        )
      : [];
  return merge([...eye(bore * 0.98, lod), neck, tube, ...pipes, ...ports]);
}

/** The rod, eye at the origin, running `length` metres back along −X into the barrel. */
export function rod(r: Ram, length: number, lod: Lod): Mesh {
  const long = length;
  const shaft = lathe({
    profile: [
      [r.rod, -long],
      [r.rod, -r.rod * 0.9],
    ],
    segments: ([20, 8, 5] as const)[lod],
    axis: 'x',
    caps: true,
    color: [0.86, 0.87, 0.9],
    strip: 'chrome',
  });
  const head = block([r.rod * 2.4, EYE * 1.7, r.rod * 2.5], [-r.rod * 1.6, 0, 0], {
    color: COLOR.frame,
    lod,
  });
  return merge([...eye(r.bore * 0.86, lod), head, shaft]);
}

/** Turned from +X onto the ram's own line at rest. */
export const laid = (mesh: Mesh, r: Ram): Mesh =>
  place(mesh, { pitch: dmath.atan2(-(r.to[1] - r.from[1]), r.to[0] - r.from[0]) });
