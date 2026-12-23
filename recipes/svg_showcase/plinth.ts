// The board the drawings and their solids share: a lacquered walnut plinth, worn, whose front face
// carries each source drawing as a maple inlay with the name of the call that made it solid.

import {
  box,
  dmath,
  extrudeSvg,
  hex,
  type Lod,
  type Mesh,
  merge,
  svgShape,
  text,
  tiled,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compact } from '../_lib/face/compact.ts';
import { asBoard } from '../_lib/wood/long-boards.ts';
import { AMPHORA, CAR_FRONT, CAR_SIDE, CAR_TOP, GEAR } from './drawings.ts';

export const PLINTH: Vec3 = [0.5, 1.9, 0.2];
/** Y of the three exhibits along the board. */
export const AT = { gear: -0.6, amphora: 0, car: 0.56 } as const;
const WALNUT = hex('#5a3d2a');
/** The same on the pale long boards, which bring no brown of their own. */
const WALNUT_BARE = hex('#5c3a26');
const SCUFF = hex('#a07a55');
/** Pale maple: the stringing round the top and the inlaid drawings. */
const MAPLE = hex('#d8c29a');

/**
 * A lacquered walnut plinth that has stood in a workshop: a maple stringing inlay round its top, the
 * front arris rubbed through to pale wood where hands and tools catch it.
 */
export function plinth(lod: number): Mesh {
  const [L, W, H] = PLINTH;
  const out: Mesh[] = [
    box({ size: PLINTH, color: WALNUT, strip: 'oak', bevel: lod < 2 ? 0.006 : 0 }),
  ];
  const m = 0.012; // stay inside the 6 mm bevel
  // Its veneers, 0.5 mm over the box: the box's own faces drew the oak band's plank joints and pale edge
  // rows. Each is a leaf cut in one length, three of them side by side on the top.
  let leaf = 0;
  const veneer = (origin: Vec3, u: Vec3, v: Vec3): void => {
    const [long, wide] = [u, v].map((a) => dmath.norm(a)) as [number, number];
    const part = (a: Vec3, from: Vec3, by: number): number =>
      ((a[0] - from[0]) * v[0] + (a[1] - from[1]) * v[1] + (a[2] - from[2]) * v[2]) / (by * by);
    const run = (a: Vec3): number =>
      ((a[0] - origin[0]) * u[0] + (a[1] - origin[1]) * u[1] + (a[2] - origin[2]) * u[2]) / long;
    const flat = tiled({ origin, u, v, color: WALNUT_BARE, strip: 'oak', vMetres: 2 * wide });
    out.push(asBoard(flat, leaf++, wide, (p) => [run(p), part(p, origin, wide)]));
  };
  const [x, y] = [L / 2 - m, W / 2 - m];
  const up: Vec3 = [0, 0, H - 2 * m];
  for (const k of [0, 1, 2])
    veneer([x - (2 * x * k) / 3, -y, H + 0.0005], [0, 2 * y, 0], [(-2 * x) / 3, 0, 0]);
  veneer([L / 2 + 0.0005, -y, m], [0, 2 * y, 0], up);
  veneer([-L / 2 - 0.0005, y, m], [0, -2 * y, 0], up);
  veneer([x, y + m + 0.0005, m], [-2 * x, 0, 0], up);
  veneer([-x, -y - m - 0.0005, m], [2 * x, 0, 0], up);
  // Maple stringing 8 mm wide, 3 cm in from every edge: a closed inlay border on all four sides.
  const s = 0.03;
  for (const [cx, cy, sx, sy] of [
    [L / 2 - s, 0, 0.008, W - 2 * s + 0.008],
    [-L / 2 + s, 0, 0.008, W - 2 * s + 0.008],
    [0, W / 2 - s, L - 2 * s - 0.008, 0.008],
    [0, -W / 2 + s, L - 2 * s - 0.008, 0.008],
  ] as const)
    out.push(
      box({
        size: [sx, sy, 0.001],
        at: [cx, cy, H + 0.002],
        color: MAPLE,
        strip: 'oak',
        omit: ['bottom'],
      }),
    );
  if (lod === 0)
    // Rubbed-through lacquer along the front top arris, in three worn stretches.
    for (const [y, w, h] of [
      [-0.66, 0.09, 0.01],
      [-0.52, 0.05, 0.007],
      [-0.26, 0.07, 0.009],
      [0.3, 0.11, 0.01],
      [0.47, 0.04, 0.006],
      [0.7, 0.08, 0.008],
    ] as const)
      out.push(
        box({
          size: [0.001, w, h],
          at: [L / 2 + 0.0005, y, H - 0.006 - h],
          color: SCUFF,
          strip: 'oak',
          omit: ['back', 'left', 'right', 'top', 'bottom'],
        }),
      );
  return merge(out);
}

/** The faces of an inlay that look out of the front: all of it that shows far off. */
const frontOf = (m: Mesh): Mesh =>
  compact(
    m,
    Array.from(m.indices).filter((_, i, all) => {
      const t = i - (i % 3);
      return [0, 1, 2].every((k) => (m.normals[(all[t + k] ?? 0) * 3] ?? 0) > 0.9);
    }),
  );

/** The drawings, flat, under the solids they became; `y` is each group's middle. The words that name
 *  the calls are for a reader close by (LOD0). */
export function inlays(lod: Lod): Mesh {
  const x = PLINTH[0] / 2 + 0.0015;
  const mid = 0.118;
  const flat = (svg: string, y: number, scale: number, z = mid): Mesh =>
    extrudeSvg(svg, {
      scale,
      origin: 'centre',
      view: 'front',
      depth: 0.003,
      bevel: 0,
      tolerance: 0.0004,
      lod: Math.min(2, lod + 1),
      at: [x, y, z],
      color: MAPLE,
    });
  const says = (words: string, y: number): Mesh[] =>
    lod === 0
      ? [
          text(words, {
            origin: [PLINTH[0] / 2, y, 0.02],
            height: 0.026,
            color: MAPLE,
            font: 'sans',
            weight: 0.15,
            align: 'centre',
            segments: 1,
          }),
        ]
      : [];
  const car = 0.00036;
  const profile = AT.amphora + 0.018;
  const axis = profile + svgShape(AMPHORA, { scale: 0.0012 }).min[0];
  const drawn = merge([
    flat(GEAR, AT.gear, 0.0012),
    ...says('extrudeSvg', AT.gear),
    // The half profile, and against its straight left edge the axis it is spun about.
    flat(AMPHORA, profile, 0.0012),
    box({ size: [0.003, 0.002, 0.13], at: [x, axis - 0.001, mid - 0.065], color: MAPLE }),
    ...says('latheSvg', AT.amphora),
    flat(CAR_FRONT, AT.car - 0.155, car),
    flat(CAR_SIDE, AT.car - 0.02, car),
    flat(CAR_TOP, AT.car + 0.15, car),
    ...says('visualHull', AT.car),
  ]);
  return lod === 2 ? frontOf(drawn) : drawn;
}
