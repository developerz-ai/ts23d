// The sword's blade after Met 14.25.1096: a thin lens in section, one short fuller that runs out in a
// point, a long taper and a rounded tip. Lies in the XY plane, shoulder at x = 0, tip at +X.

import { dmath, type Mesh, merge, type Rng, type Vec2 } from '@developerz.ai/ts23d';
import { HILT_STEEL, STEEL } from './metals.ts';
import { along, dressed, quilt, type Stitch, smooth01, spots, tinted, wander } from './shape.ts';

export const BLADE = { length: 0.791, width: 0.0453, fuller: 0.208 } as const;

/** Half width, read off the museum photo every few centimetres. */
const HALF: readonly Vec2[] = [
  [0, 0.02265],
  [0.349, 0.01885],
  [0.48, 0.01665],
  [0.6, 0.0151],
  [0.671, 0.01395],
  [0.71, 0.0128],
  [0.735, 0.0112],
  [0.753, 0.0092],
  [0.768, 0.0069],
  [0.78, 0.0045],
  [0.787, 0.0023],
  [0.7902, 0.0007],
  [0.791, 0],
];

/** Half thickness on the centre line. */
const THICK: readonly Vec2[] = [
  [0, 0.0025],
  [0.2, 0.00225],
  [0.45, 0.0019],
  [0.68, 0.0015],
  [0.76, 0.00125],
  [0.791, 0.0002],
];

/** Fractions of the half width and of the fuller where the section has points, edge to centre. */
const ACROSS = [
  { flat: [1, 0.93, 0.78, 0.52], fuller: [1, 0.92, 0.74, 0.45, 0] },
  { flat: [1, 0.72], fuller: [1, 0] },
  { flat: [1], fuller: [0] },
] as const;

const fullerHalf = (x: number): number =>
  along(
    [
      [0, 0.0047],
      [0.15, 0.0043],
      [0.185, 0.003],
      [BLADE.fuller, 0.0012],
    ],
    x,
  );
const fullerDepth = (x: number): number =>
  0.0011 * (1 - smooth01((x - 0.13) / (BLADE.fuller - 0.13)));

function heightAt(x: number, y: number, w: number): number {
  const t = along(THICK, x);
  const k = w > 0 ? Math.min(1, Math.abs(y) / w) : 1;
  const lens = 1 - k * k * (0.75 + 0.25 * k);
  const f = Math.abs(y) / fullerHalf(x);
  return t * lens - (f < 1 ? fullerDepth(x) * Math.sqrt(1 - f * f) : 0);
}

interface Nick {
  readonly x: number;
  readonly side: 1 | -1;
  readonly deep: number;
  readonly half: number;
}

export function blade(rng: Rng, lod: 0 | 1 | 2): Mesh {
  const seed = rng.int(1, 1e6);
  const nicks: Nick[] =
    lod === 0
      ? spots(rng, 8, 0.2, 0.7).map((x) => ({
          x,
          side: rng.next() < 0.65 ? 1 : -1,
          deep: rng.range(0.0002, 0.0008),
          half: rng.range(0.0008, 0.002),
        }))
      : [];
  const step = [0.03, 0.12, 0.4][lod] ?? 0.03;
  const even = Array.from({ length: Math.ceil(0.7 / step) }, (_, i) => i * step);
  const tip = HALF.map((h) => h[0]).filter((x) => x >= 0.7);
  const xs = [
    -0.006,
    ...even.filter((x) => x < 0.7),
    ...(lod === 0 ? [0.14, 0.165, 0.195, BLADE.fuller, 0.215] : []),
    ...(lod === 1 ? [BLADE.fuller, 0.735, 0.768, 0.787, 0.791] : lod === 0 ? tip : [0.735, 0.791]),
    ...nicks.flatMap((n) => [n.x - n.half, n.x, n.x + n.half]),
  ].sort((a, b) => a - b);
  const stations = xs.filter((x, i) => i === 0 || x - (xs[i - 1] ?? -1) > 0.0004);

  const pattern = ACROSS[lod];
  const face = (top: 1 | -1): Mesh =>
    quilt(
      stations.map((x): Stitch[] => {
        const w = along(HALF, Math.max(0, x));
        const f = Math.min(fullerHalf(x), w * 0.4);
        const half = [...pattern.flat.map((k) => k * w), ...pattern.fuller.map((k) => k * f)];
        const ys = [
          ...half,
          ...half
            .slice(0, -1)
            .map((y) => -y)
            .reverse(),
        ];
        return (top > 0 ? ys : ys.reverse()).map((y0) => {
          const edge = Math.abs(y0) >= w * 0.999;
          const bite = edge
            ? nicks
                .filter((n) => n.side * y0 > 0 && Math.abs(n.x - x) < 1e-6)
                .reduce((d, n) => d + n.deep, 0)
            : 0;
          const drift = lod === 0 && edge ? 0.00014 * wander(x, 0.05, seed + Math.sign(y0)) : 0;
          const y = y0 - Math.sign(y0) * Math.min(w, bite + Math.abs(drift));
          const z = edge ? 0 : top * heightAt(x, y0, w);
          return { p: [x, y, z], m: [x + (top > 0 ? 0.01 : 0.43), y + 0.0237] };
        });
      }),
    );
  const metal = tinted(merge([face(1), face(-1)]), ([x, y, z]) => {
    const w = along(HALF, Math.max(0, x));
    const rim = smooth01((Math.abs(y) / Math.max(w, 1e-4) - 0.8) / 0.18);
    const inside = Math.abs(y) < fullerHalf(x) * 0.95 && x < BLADE.fuller ? 1 : 0;
    const guard = 1 - smooth01(x / 0.012);
    const flat = Math.abs(z) < 1e-6 ? 0.06 : 0;
    return 0.9 + 0.1 * rim + flat - 0.16 * inside * (fullerDepth(x) / 0.0011) - 0.3 * guard;
  });
  const steel = dressed(metal, { board: STEEL, hardAngle: lod === 0 ? 24 : 18, lod });
  return lod === 0 ? merge([steel, mark(0.0425)]) : steel;
}

/** The smith's mark: a small cross of copper hammered into the fuller. */
function mark(at: number): Mesh {
  const arm = (turn: number): Mesh => {
    const [c, s] = [dmath.cos(turn), dmath.sin(turn)];
    const p = (u: number, v: number): Stitch => {
      const [x, y] = [at + u * c - v * s, u * s + v * c];
      return { p: [x, y, heightAt(x, y, BLADE.width / 2) + 0.00008], m: [x, y + 0.02] };
    };
    const knots: readonly Vec2[] = [
      [-0.0031, 0.0009],
      [-0.0012, 0.0003],
      [0, 0.0006],
      [0.0012, 0.0003],
      [0.0031, 0.0009],
    ];
    return quilt(knots.map(([u, w]) => [p(u, w), p(u, -w)]));
  };
  const copper = tinted(merge([arm(0.6), arm(2.3)]), () => [0.42, 0.2, 0.11]);
  return dressed(copper, { board: HILT_STEEL, hardAngle: 40, lod: 0 });
}
