// The bench stand: a base with a sloped front that names the joint above each plate, a bolted
// post, and the housing whose bore takes the arm's peg, sawn open so the peg can be seen in it.

import {
  type BuildContext,
  box,
  hex,
  type Mesh,
  place,
  prism,
  stripRect,
  text,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { hexHead } from '../_parts/hex_bolt.ts';
import { METRIC } from '../_parts/metric.ts';
import { GRIP_X } from './clamp.ts';
import { PEG, X } from './links.ts';
import { CAST, FROM, type Lod, openTube, painted, solid, TO, turned, type Wear } from './turned.ts';

const PAPER = hex('#e6e4dc');
const INK = hex('#1d2329');
const OAK = hex('#e2bd8a');

/** The base in section (y, z): a flat bench block with its front edge sloped back 50 degrees. */
const TOP = 0.06;
const SECTION: readonly Vec2[] = [
  [-0.15, 0],
  [0.12, 0],
  [0.12, TOP - 0.004],
  [0.116, TOP],
  [-0.1, TOP],
  [-0.147, 0.006],
  [-0.15, 0.003],
];
const FAR: readonly Vec2[] = [
  [-0.15, 0],
  [0.12, 0],
  [0.12, TOP],
  [-0.1, TOP],
];
const X0 = -0.11;
const X1 = 0.73;

/** The housing: its bore is a slide fit on the peg. */
const HOUSING = { r: 0.06, bore: PEG + 0.0006 } as const;
/** The window, along X and round it (degrees, 0 = +Y, 90 = up): it opens to the front and up. */
export const WINDOW = { x0: 0.026, x1: 0.084, from: 200, to: 455 } as const;

/** Joint names and where along the base each one's plate sits: under the joint. */
export const PLATES: readonly { readonly x: number; readonly name: string }[] = [
  { x: 0.055, name: '1 SOCKET' },
  { x: X.elbow, name: '2 FLUSH' },
  { x: X.wrist - 0.035, name: '3 FLUSH' },
  { x: GRIP_X + 0.05, name: '4 GRIP' },
];

export function stand(ctx: BuildContext, z: number, wear: Wear): void {
  const { lod } = ctx;
  ctx.part('stand_base', solid([plinth(lod), ...PLATES.flatMap((p) => plate(p.x, p.name, lod))]));
  ctx.part('stand_post', solid(post(z, lod)));
  ctx.part('stand_socket', solid(housing(z, lod, wear)));
}

/** The oak block, its grain running the block's length (a prism's own UVs run round it). */
function plinth(lod: Lod): Mesh {
  const m = place(
    prism({
      profile: lod === 2 ? FAR : SECTION,
      plane: 'yz',
      depth: X1 - X0,
      centred: false,
      color: OAK,
      strip: 'oak',
    }),
    { at: [X0, 0, 0] },
  );
  const row = stripRect('oak');
  const uvs = m.uvs.slice();
  for (let v = 0; v < uvs.length / 2; v++) {
    const [x, y, z] = [0, 1, 2].map((k) => m.positions[v * 3 + k] ?? 0) as [number, number, number];
    const end = Math.abs(m.normals[v * 3] ?? 0) > 0.5;
    // Across the grain: round the block from the foot of its slope to the back edge.
    const across = end ? z / 0.3 : (y + z + 0.15) / 0.36;
    uvs[v * 2] = row.u0 + ((end ? y : x) / row.metres) * (row.u1 - row.u0);
    uvs[v * 2 + 1] = row.v0 + (0.04 + 0.92 * across) * (row.v1 - row.v0);
  }
  return { ...m, uvs };
}

/** The slope, bottom to top: its foot, its length and its direction in (y, z). */
const FOOT: Vec2 = [-0.147, 0.006];
const RISE = { y: 0.047, z: TOP - 0.006 } as const;
const LONG = Math.sqrt(RISE.y * RISE.y + RISE.z * RISE.z);
const UP = { y: RISE.y / LONG, z: RISE.z / LONG } as const;
/** The point `up` metres along the slope from its foot and `out` metres off it. */
const onSlope = (up: number, out: number): Vec2 => [
  FOOT[0] + UP.y * up - UP.z * out,
  FOOT[1] + UP.z * up + UP.y * out,
];

/** A slab lying on the slope between two heights on it, from x0 to x1. */
const slab = (
  x: readonly [number, number],
  up: readonly [number, number],
  out: number,
  color: Vec3,
): Mesh =>
  place(
    prism({
      profile: [
        onSlope(up[0], out),
        onSlope(up[1], out),
        onSlope(up[1], -0.002),
        onSlope(up[0], -0.002),
      ],
      plane: 'yz',
      depth: x[1] - x[0],
      centred: false,
      color,
      strip: 'plain',
    }),
    { at: [x[0], 0, 0] },
  );

/** A pale plate with the joint's number and kind over a two-colour bar: blue meets orange. */
function plate(x: number, name: string, lod: Lod): Mesh[] {
  if (lod === 2) return [];
  const half = 0.064;
  const [low, high] = [0.012, 0.06];
  const paper = slab([x - half, x + half], [low, high], 0.0015, PAPER);
  if (lod === 1) return [paper];
  const [ty, tz] = onSlope(low + 0.019, 0.0015);
  return [
    paper,
    slab([x - half + 0.008, x], [low + 0.006, low + 0.012], 0.0024, FROM),
    slab([x, x + half - 0.008], [low + 0.006, low + 0.012], 0.0024, TO),
    text(name, {
      origin: [x, ty, tz],
      along: [1, 0, 0],
      up: [0, UP.y, UP.z],
      height: 0.019,
      color: INK,
      font: 'sans',
      weight: 0.16,
      segments: 1,
      align: 'centre',
      maxWidth: 2 * half - 0.012,
    }),
  ];
}

/** Foot, web and saddle under the housing. */
function post(z: number, lod: Lod): Mesh[] {
  const top = z - HOUSING.r * 0.72;
  const web = prism({
    profile:
      lod === 2
        ? [
            [0.012, TOP],
            [0.098, TOP],
            [0.094, top],
            [0.016, top],
          ]
        : [
            [0, TOP + 0.01],
            [0.11, TOP + 0.01],
            [0.094, TOP + 0.05],
            [0.094, top],
            [0.016, top],
            [0.016, TOP + 0.05],
          ],
    plane: 'xz',
    depth: 0.036,
    color: CAST,
    strip: 'steel_painted',
  });
  if (lod === 2) return [web];
  const foot = box({
    size: [0.16, 0.13, 0.012],
    at: [0.055, 0, TOP],
    color: CAST,
    strip: 'steel_painted',
    bevel: lod === 0 ? 0.003 : 0,
    ...(lod === 1 ? { omit: ['bottom'] } : {}),
  });
  const m = METRIC.M10;
  // Under a pixel and a half at LOD1's distance, on a black foot.
  if (lod === 1) return [web, foot];
  const bolts = [-0.063, 0.063].flatMap((dx) =>
    [-0.048, 0.048].map((y) => place(hexHead(m.s, m.k, lod), { at: [0.055 + dx, y, TOP + 0.012] })),
  );
  return [web, foot, ...bolts];
}

function housing(z: number, lod: Lod, wear: Wear): Mesh[] {
  const { r, bore } = HOUSING;
  const edge = lod === 0 ? 0.003 : 0;
  /** A ring of the drum, closed on itself: outside, both faces and the bore. */
  const ring = (x0: number, x1: number): Mesh => {
    const rim: Vec2[] =
      lod === 0
        ? [
            [r - edge, x0],
            [r, x0 + edge],
            [r, x1 - edge],
            [r - edge, x1],
          ]
        : [
            [r, x0],
            [r, x1],
          ];
    return painted([[bore, x0], ...rim, [bore, x1], [bore, x0]], TO, z, lod, wear);
  };
  // Far away the window is under a pixel: one plain drum, open at the mouth.
  if (lod === 2)
    return [
      turned(
        [
          [0, 0],
          [r, 0],
          [r, X.mouth],
          [bore, X.mouth],
          [bore, X.mouth - 0.03],
        ],
        TO,
        z,
        lod,
      ),
    ];
  return [
    painted(
      [
        [0, 0],
        [r - edge, 0],
        ...(lod === 0 ? ([[r, edge]] as const) : []),
        [r, WINDOW.x0],
        [bore, WINDOW.x0],
        [bore, 0.02],
        [0, 0.02],
      ],
      TO,
      z,
      lod,
      wear,
    ),
    openTube({ r, bore, x0: WINDOW.x0, x1: WINDOW.x1 }, WINDOW.from, WINDOW.to, z, lod),
    ring(WINDOW.x1, X.mouth),
  ];
}
