// The bench stand: a base with a sloped front that names the joint above each plate, a bolted
// post, and the housing whose bore takes the arm's peg, sawn open so the peg can be seen in it.

import {
  type BuildContext,
  box,
  hex,
  type Mesh,
  merge,
  place,
  prism,
  text,
  tiled,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cutToBoard } from '../_lib/surface/sheet-map.ts';
import { hexHead } from '../_parts/hex_bolt.ts';
import { METRIC } from '../_parts/metric.ts';
import { GRIP_X } from './clamp.ts';
import { PEG, X } from './links.ts';
import { OAK_FACE, oakEnd } from './oak.ts';
import { CAST, FROM, type Lod, openTube, painted, solid, TO, turned, type Wear } from './turned.ts';

const PAPER = hex('#e6e4dc');
const INK = hex('#1d2329');
/** Oiled oak, no two boards the same shade. */
const OAK = hex('#a57d50');
const SHADES: readonly Vec3[] = [OAK, hex('#96693f'), hex('#b28b5c')];
/** Workshop dirt lies in the joints: the eased arrises keep this share of the board's tone. */
const GRIMED = 0.3;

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
export const X0 = -0.11;
export const X1 = 0.73;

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
  const plates = lod === 2 ? farPlates() : PLATES.flatMap((p) => plate(p.x, p.name, lod));
  ctx.part('stand_base', solid([plinth(lod), ...plates]));
  ctx.part('stand_post', solid(post(z, lod)));
  ctx.part('stand_socket', solid(housing(z, lod, wear)));
}

/** Where one board of the block ends and the next begins, in y: the front one carries the slope. */
export const JOINTS = [-0.15, -0.036, 0.04, 0.12] as const;
const OAK_END = oakEnd(JOINTS.map((y) => y - JOINTS[0]));
/** How far the arrises along a joint are planed off (m): the groove a finger feels. */
const EASED = 0.0032;

/**
 * The bench block: three oak boards jointed edge to edge, each with its own grain and shade, the arris
 * at every joint eased off so that it shows. (One slab wore the strip's floor boards, joints and all.)
 */
function plinth(lod: Lod): Mesh {
  const whole = lod === 2 ? FAR : SECTION;
  return merge(
    JOINTS.slice(1).map((to, i) => {
      const from = JOINTS[i] ?? to;
      const cut = whole.filter(([y, z]) => y > from && y < to && z > 0);
      const [left, right] = [i === 0, i === JOINTS.length - 2];
      const e = lod === 2 ? 0 : EASED;
      const profile: Vec2[] = [
        [from, 0],
        [to, 0],
        ...(right
          ? []
          : ([
              [to, TOP - e],
              [to - e, TOP],
            ] as Vec2[])),
        ...(right && lod === 2
          ? ([[to, TOP]] as Vec2[])
          : right
            ? ([[to, TOP - 0.004]] as Vec2[])
            : []),
        ...cut,
        ...(left
          ? lod === 2
            ? []
            : ([[from, 0.003]] as Vec2[])
          : ([
              [from + e, TOP],
              [from, TOP - e],
            ] as Vec2[])),
      ];
      const board = place(
        prism({
          profile,
          plane: 'yz',
          depth: X1 - X0,
          centred: false,
          color: SHADES[i] ?? OAK,
          strip: 'oak',
        }),
        { at: [X0, 0, 0] },
      );
      return grained(lod === 2 ? shown(board, from, to) : grimed(board), lod, i);
    }),
  );
}

/** Metres down the plank and across it where each board was cut from it: no two alike. */
export const CUT_FROM: readonly Vec2[] = [
  [0, 0.008],
  [0.37, 0.004],
  [0.71, 0.05],
];

/** Board `i` with its grain along X, up the slope and on over the top; its ends show the rings. */
function grained(m: Mesh, lod: Lod, i: number): Mesh {
  const [along, start] = CUT_FROM[i] ?? [0, 0];
  const across = lod === 0 ? start : 0;
  const from = i === 0 ? FOOT[0] + RISE.y - LONG : (JOINTS[i] ?? 0);
  const split = (ends: boolean): Mesh => {
    const kept: number[] = [];
    for (let t = 0; t < m.indices.length; t += 3)
      if (Math.abs(m.normals[(m.indices[t] ?? 0) * 3] ?? 0) > 0.9 === ends)
        kept.push(...m.indices.slice(t, t + 3));
    return { ...m, indices: Uint32Array.from(kept) };
  };
  // Far: one row holds the whole board, so nothing is cut.
  const spread: Vec2 = (
    [
      [1, 1],
      [2, 2.3],
      [4, 4.6],
    ] as const
  )[lod];
  const faces = cutToBoard(
    split(false),
    OAK_FACE,
    ([x, y, z], n) => [
      along + x - X0,
      // The underside lies on the bench: a sliver of the board does for it, uncut.
      n[2] < 0 && z < 1e-6
        ? (y - from) / 9
        : across +
          (i === 0 && y < FOOT[0] + RISE.y ? Math.max(-across, (y - FOOT[0]) / UP.y) : y - from) +
          // Down the back edge the board goes on.
          (y > JOINTS[3] - 1e-6 ? TOP - z : 0),
    ],
    spread,
  );
  const ends = cutToBoard(
    split(true),
    OAK_END,
    ([, y, z]) => [y - JOINTS[0], z],
    lod === 0 ? [1, 1] : [1, 2],
  );
  return merge([faces, ends]);
}

/** The board with dirt on its eased arrises: the narrow faces that slope down into a joint. */
function grimed(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let v = 0; v < m.positions.length; v += 3) {
    const [y, z] = [m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    const [ny, nz] = [Math.abs(m.normals[v + 1] ?? 0), m.normals[v + 2] ?? 0];
    const beside = JOINTS.slice(1, -1).some((j) => Math.abs(y - j) < EASED + 1e-6);
    if (!beside || z < TOP - EASED - 1e-6 || ny < 0.5 || nz < 0.5) continue;
    for (let k = 0; k < 3; k++) colors[v + k] = (colors[v + k] ?? 0) * GRIMED;
  }
  return { ...m, colors };
}

/** A far board without the faces nobody sees: its underside, and where it meets the next one. */
function shown(m: Mesh, from: number, to: number): Mesh {
  const hidden = (t: number): boolean => {
    const at = (axis: 1 | 2, v: number): boolean =>
      [0, 1, 2].every(
        (k) => Math.abs((m.positions[(m.indices[t + k] ?? 0) * 3 + axis] ?? 0) - v) < 1e-6,
      );
    return at(2, 0) || (from > JOINTS[0] && at(1, from)) || (to < JOINTS[3] && at(1, to));
  };
  const kept = Array.from({ length: m.indices.length / 3 }, (_, i) => i * 3).filter(
    (t) => !hidden(t),
  );
  return {
    ...m,
    indices: Uint32Array.from(kept.flatMap((t) => [...m.indices.slice(t, t + 3)])),
  };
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

/** Half a plate along the base, and the heights on the slope between which it lies. */
const PLATE = { half: 0.064, low: 0.012, high: 0.06 } as const;
/** Far, a plate is a bare quad with its lettering and its bar stirred in; the second and the third, a
 *  finger apart, are one. Without them the base had lost what makes its front pale. */
const FAR_PAPER: Vec3 = [PAPER[0] * 0.8, PAPER[1] * 0.8, PAPER[2] * 0.8];
function farPlates(): Mesh[] {
  const [a, b, c, d] = PLATES.map((p) => p.x);
  return [
    [a, a],
    [b, c],
    [d, d],
  ].map(([from = 0, to = 0]) => {
    const [low, high] = [onSlope(PLATE.low, 0.0015), onSlope(PLATE.high, 0.0015)];
    return tiled({
      origin: [from - PLATE.half, ...low],
      u: [to - from + 2 * PLATE.half, 0, 0],
      v: [0, high[0] - low[0], high[1] - low[1]],
      color: FAR_PAPER,
    });
  });
}

/** A pale plate with the joint's number and kind over a two-colour bar: blue meets orange. */
function plate(x: number, name: string, lod: 0 | 1): Mesh[] {
  const { half, low, high } = PLATE;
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
  // Far, without its foot on the base and its head inside the drum: they pay for the plates.
  if (lod === 2) {
    const kept: number[] = [];
    for (let t = 0; t < web.indices.length; t += 3) {
      const tri = [...web.indices.slice(t, t + 3)];
      if (tri.every((v) => Math.abs(web.normals[v * 3 + 2] ?? 0) < 0.9)) kept.push(...tri);
    }
    return [{ ...web, indices: Uint32Array.from(kept) }];
  }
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
