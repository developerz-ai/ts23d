// The log grapple and what it holds. It swings on a pin under the bridge; two curved claws, one inside
// the other, are shut by a ram between their upper arms. Asset space, standing; the entry moves
// everything onto the pin.

import {
  dmath,
  lathe,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  type Rng,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { noise } from '../_lib/surface/noise.ts';
import { type Board, cutToBoard } from '../_lib/surface/sheet-map.ts';
import { HANGER } from './bridge.ts';
import { bolts, circleY, hose, pin } from './fittings.ts';
import { block, COLOR, type Corner, plate, turned } from './kit.ts';
import { BARK, LOG_END, STEEL } from './materials.ts';
import type { Lod } from './plan.ts';

/** Middle of the bundle, and the logs in it: [y, z] from the middle, radius, how far ahead. */
const BUNDLE_Z = 1.13;
const LOGS = [
  { y: 0.17, z: -0.145, r: 0.178, ahead: 0.05, long: 3.02 },
  { y: -0.17, z: -0.153, r: 0.17, ahead: -0.07, long: 2.94 },
  { y: -0.012, z: 0.14, r: 0.166, ahead: 0.02, long: 3.08 },
] as const;

/** Pins the claws turn on. */
const CLAW = { y: 0.13, z: 1.74 } as const;

/** The same, in asset space. */
export const LOGS_AT = LOGS.map((o) => ({ ...o, z: BUNDLE_Z + o.z }));

/** One claw in the YZ plane, for +Y; its tip passes under the bundle. */
const CLAW_OUTLINE: Corner[] = [
  [CLAW.y - 0.045, CLAW.z + 0.055, 0.05],
  [CLAW.y + 0.19, CLAW.z + 0.075, 0.06],
  [CLAW.y + 0.21, CLAW.z - 0.02, 0.06],
  [0.41, 1.48, 0.16],
  [0.475, 1.18, 0.2],
  [0.425, 0.88, 0.2],
  [0.28, 0.755, 0.16],
  [-0.03, 0.77, 0.01],
  [-0.03, 0.8, 0.01],
  [0.25, 0.815, 0.05],
  [0.355, 0.93, 0.06],
  [0.385, 1.16, 0.18],
  [0.31, 1.42, 0.16],
  [CLAW.y + 0.02, CLAW.z - 0.1, 0.08],
];

/** `plate` cuts in XZ along Y; a claw is cut in YZ along X. */
const standing = (m: Mesh, side: 1 | -1, x: number): Mesh =>
  place(place(m, { yaw: Math.PI / 2 }), { scale: [1, side, 1], at: [x, 0, 0] });

function claw(side: 1 | -1, at: readonly number[], lod: Lod): Mesh[] {
  const steel = { color: COLOR.body, lod };
  const one = plate({ ...steel, outline: CLAW_OUTLINE, thick: 0.022, bevel: 0.004 });
  const shell = at.map((x) => standing(one, side, x));
  // Cross plates tie a pair of blades together and carry the wear.
  const wide = Math.max(...at) - Math.min(...at);
  const ties =
    wide > 0 && lod < 2
      ? (
          [
            [0.405, 1.3, 1.36],
            [0.408, 1.04, 1.73],
            [0.31, 0.822, 2.35],
          ] as const
        ).map(([y, z, turn]) =>
          place(block([wide, 0.12, 0.014], [0, 0, 0], { color: COLOR.frame, lod }), {
            roll: side * turn,
            at: [0, side * y, z],
          }),
        )
      : [];
  return [...shell, ...ties];
}

export function grapple(lod: Lod): Mesh {
  const frame = { color: COLOR.frame, lod };
  const [, , top] = HANGER;
  const link = [
    plate({
      ...frame,
      thick: 0.146,
      outline: [
        [0.055, top + 0.055, 0.05],
        [0.045, top - 0.24, 0.02],
        [-0.045, top - 0.24, 0.02],
        [-0.055, top + 0.055, 0.05],
      ],
    }),
  ];
  // Rotator: turns the load so logs can be lined up with the machine.
  const rotator = turned(
    [
      [0.085, top - 0.3],
      [0.14, top - 0.29],
      [0.14, top - 0.2],
      [0.12, top - 0.18],
      [0.08, top - 0.175],
    ],
    [0, 0, 0],
    { color: COLOR.dark, lod, axis: 'z', segments: [28, 12, 6] },
  );
  const headTop = top - 0.3;
  const head = [
    block([0.26, 0.34, 0.03], [0, 0, headTop - 0.01], frame),
    ...[0.115, -0.115].map((x) =>
      place(
        plate({
          ...frame,
          thick: 0.024,
          outline: [
            [0.16, headTop, 0.01],
            [CLAW.y + 0.06, CLAW.z - 0.05, 0.05],
            [-CLAW.y - 0.06, CLAW.z - 0.05, 0.05],
            [-0.16, headTop, 0.01],
          ],
        }),
        { yaw: Math.PI / 2, at: [x, 0, 0] },
      ),
    ),
  ];
  const pins = [CLAW.y, -CLAW.y].map((y) =>
    place(pin([0, 0, 0], 0.03, 0.14, lod), { yaw: Math.PI / 2, at: [0, y, CLAW.z] }),
  );
  const parts = [
    ...link,
    rotator,
    ...head,
    ...pins,
    ...claw(1, [0.075, -0.075], lod),
    ...claw(-1, [0], lod),
  ];
  if (lod === 2) return merge(parts);
  // The closing ram, pinned to the outer ends of both claws.
  const [ry, rz] = [CLAW.y + 0.155, CLAW.z + 0.035];
  const ram = [
    turned(
      [
        [0.04, -ry + 0.05],
        [0.04, 0.1],
        [0.046, 0.102],
        [0.046, 0.14],
      ],
      [0, 0, rz],
      { color: COLOR.dark, lod, segments: [18, 8, 6] },
    ),
    lathe({
      profile: [
        [0.022, 0.13],
        [0.022, ry - 0.02],
      ],
      segments: lod === 0 ? 14 : 6,
      axis: 'y',
      at: [0, 0, rz],
      color: [0.86, 0.87, 0.9],
      strip: 'chrome',
    }),
    // The left claw is a pair of blades, the right one runs between them.
    ...(
      [
        [ry, 0.092],
        [-ry, 0.055],
      ] as const
    ).map(([y, half]) =>
      turned(
        [
          [0.045, -half],
          [0.045, half],
        ],
        [0, y, rz],
        { color: COLOR.steel, lod, board: STEEL, axis: 'x', segments: [16, 8, 6] },
      ),
    ),
  ];
  const lines = [0.03, -0.03].flatMap((x) =>
    hose(
      [
        [x, 0.07, top - 0.02],
        [x * 1.6, 0.17, top - 0.12],
        [x * 1.8, 0.19, top - 0.26],
        [x * 1.4, 0.1, headTop + 0.02],
      ],
      0.011,
      lod,
    ),
  );
  const heads = bolts(
    circleY([0, 0, 0], 0.118, lod === 0 ? 8 : 0).map(([x, , y]): Vec3 => [x, y, top - 0.183]),
    0.02,
    'z',
    { lod },
  );
  return merge([...parts, ...ram, ...lines, ...heads]);
}

/** A trunk along X: crooked by a hand's breadth, tapered, bark that never repeats round it. */
function trunk(o: (typeof LOGS)[number], rng: Rng, lod: Lod): Mesh[] {
  const n = lod === 0 ? 22 : 10;
  const rows = lod === 0 ? 9 : 4;
  const seed = rng.int(1, 1e6);
  const [sway, phase] = [rng.range(0.008, 0.018), rng.range(0, 6)];
  const b = new MeshBuilder();
  const ring = (i: number): Vec3[] => {
    const t = i / rows;
    const x = o.ahead + (t - 0.5) * o.long;
    const mid = sway * dmath.sin(phase + t * 4);
    return Array.from({ length: n }, (_, k): Vec3 => {
      const a = (k / n) * Math.PI * 2;
      const lump = lod === 0 ? 0.012 * (noise(t * 9 + 3, (k / n) * 7, 97, 7, seed) - 0.5) : 0;
      const r = o.r * (1.04 - 0.08 * t) + lump;
      return [x, o.y + mid + r * dmath.cos(a), BUNDLE_Z + o.z + r * dmath.sin(a)];
    });
  };
  const rings = Array.from({ length: rows + 1 }, (_, i) => ring(i));
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < n; k++) {
      const quad: [Vec3 | undefined, number, number][] = [
        [rings[i]?.[k], i, k],
        [rings[i]?.[(k + 1) % n], i, k + 1],
        [rings[i + 1]?.[(k + 1) % n], i + 1, k + 1],
        [rings[i + 1]?.[k], i + 1, k],
      ];
      const ids = quad.map(([p, row, col]) =>
        b.vertex({
          p: p ?? [0, 0, 0],
          n: [0, 0, 1],
          // Three whole turns of bark board round the trunk: it closes on itself.
          uv: [(row / rows) * o.long + seed * 1e-5, (col / n) * 1.08],
          color: [1, 1, 1],
        }),
      );
      b.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
      b.tri(ids[0] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
    }
  const own = (m: Mesh, board: Board): Mesh => cutToBoard(m, board, (_p, _n, uv) => uv);
  const bark = weightedNormals(own(b.build(), BARK), { hardAngle: 60 });
  const ends = ([0, rows] as const).map((i) => sawn(rings[i] ?? [], i === 0 ? -1 : 1, own, lod));
  return [bark, ...ends];
}

/** A cut end: rings follow the bark's outline, so `y` on the material is the way from the pith. */
function sawn(
  ring: readonly Vec3[],
  out: 1 | -1,
  own: (m: Mesh, board: Board) => Mesh,
  lod: Lod,
): Mesh {
  const b = new MeshBuilder();
  const c = ring.reduce<Vec3>(
    (s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length],
    [0, 0, 0],
  );
  const n = ring.length;
  const put = (p: Vec3, u: number, v: number): number =>
    b.vertex({ p, n: [out, 0, 0], uv: [u, v], color: [1, 1, 1] });
  const inner = lod === 0 ? 0.35 : 0;
  const between = (p: Vec3): Vec3 => [
    p[0],
    c[1] + (p[1] - c[1]) * inner,
    c[2] + (p[2] - c[2]) * inner,
  ];
  const face = (a: number, d: number, e: number): void => {
    if (out > 0) b.tri(a, d, e);
    else b.tri(a, e, d);
  };
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % n] ?? p;
    const [u0, u1] = [(k / n) * 1.13, ((k + 1) / n) * 1.13];
    if (inner > 0) {
      const [a, d] = [between(p), between(q)];
      const ids = [
        put(a, u0, 0.18 * inner),
        put(p, u0, 0.1795),
        put(q, u1, 0.1795),
        put(d, u1, 0.18 * inner),
      ];
      face(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
      face(ids[0] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
      face(put(c, (u0 + u1) / 2, 0), put(a, u0, 0.18 * inner), put(d, u1, 0.18 * inner));
    } else face(put(c, (u0 + u1) / 2, 0), put(p, u0, 0.1795), put(q, u1, 0.1795));
  });
  return own(b.build(), LOG_END);
}

export function logs(rng: Rng, lod: Lod): Mesh {
  return merge(LOGS.flatMap((o, i) => trunk(o, rng.fork(`log_${i}`), lod)));
}
