// The sword's hilt after Met 14.25.1096: a guard bowed towards the blade with a pointed tongue over
// it, a corded leather grip, a wheel pommel with hollowed faces and the peened end of the tang.
// Same space as the blade: shoulder at x = 0, pommel towards −X.

import { dmath, type Mesh, merge, type Rng, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { HILT_STEEL } from './metals.ts';
import {
  along,
  cap,
  dressed,
  mix,
  quilt,
  type Stitch,
  smooth01,
  tinted,
  tube,
  wander,
} from './shape.ts';
import { corded } from './wrap.ts';

export const HILT = {
  /** Where the grip starts and ends along X. */
  grip: [-0.1012, -0.0098],
  pommel: { x: -0.1213, r: 0.0293 },
  end: -0.152,
  guard: 0.14,
  /** Middle of the guard along X. */
  guardX: -0.005,
} as const;

type Lod = 0 | 1 | 2;

export function guard(rng: Rng, lod: Lod): Mesh {
  const seed = rng.int(1, 1e6);
  const end = HILT.guard / 2 - 0.0022;
  const half = [
    [0, 0.0012, 0.003, 0.0055, 0.0085, 0.011, 0.016, 0.024, 0.033, 0.042, 0.051, 0.059, 0.0645],
    [0, 0.0085, 0.035],
    [0],
  ][lod] ?? [0];
  const ys = [
    ...half
      .slice(1)
      .map((y) => -y)
      .reverse(),
    ...half,
  ];
  const all = [-end, ...(lod === 0 ? [-end + 0.0009] : []), ...ys];
  if (lod === 0) all.push(end - 0.0009);
  all.push(end);
  const rings = all.map((y): Vec3[] => {
    const s = Math.abs(y) / end;
    const x = HILT.guardX + 0.021 * s * s * (0.8 + 0.2 * s);
    const slope = (0.021 / end) * (1.6 * s + 0.6 * s * s) * Math.sign(y);
    const len = dmath.hypot(1, slope);
    // In-plane normal of the arm, towards the point of the blade.
    const n: Vec2 = [1 / len, -slope / len];
    const lip = lod === 0 && s > 0.998 ? 0.0008 : 0;
    const drift = lod === 0 ? 0.00015 * wander(y + 1, 0.016, seed) : 0;
    const a =
      along(
        [
          [0, 0.0051],
          [0.45, 0.0042],
          [0.75, 0.0046],
          [1, 0.0063],
        ],
        s,
        true,
      ) -
      lip +
      drift;
    const b = mix(0.0092, 0.0042, smooth01(s * 1.3)) - lip;
    const c = lod === 2 ? 0 : Math.min(a, b) * 0.42;
    const tongue = lod === 2 ? 0 : 0.0062 * dmath.pow(Math.max(0, 1 - Math.abs(y) / 0.0105), 1.6);
    const at = (h: number, z: number): Vec3 => [x + n[0] * h, y + n[1] * h, z];
    return lod === 2
      ? [at(-a, b), at(a, b), at(a, -b), at(-a, -b)]
      : [
          at(-a + c, b),
          at(a - c + tongue, b),
          at(a + tongue, b - c),
          at(a + tongue, -b + c),
          at(a - c + tongue, -b),
          at(-a + c, -b),
          at(-a, -b + c),
          at(-a, b - c),
        ];
  });
  const run = all.map((y) => 0.4 + y);
  const metres = (p: Vec3): Vec2 => [p[2], p[0]];
  const body = merge([
    quilt(tube(rings, run)),
    cap([...(rings.at(-1) ?? [])], metres),
    cap([...(rings[0] ?? [])].reverse(), metres),
  ]);
  const shade = tinted(
    body,
    ([x, y]) => 0.95 - 0.3 * (1 - smooth01(Math.abs(y) / 0.02)) * (x < -0.007 ? 1 : 0.4),
  );
  return dressed(shade, { board: HILT_STEEL, hardAngle: 40, lod });
}

/** Wood core, cord wound round it, thin leather glued over. */
export function grip(lod: Lod): Mesh {
  const [x0, x1] = HILT.grip;
  const wide: readonly Vec2[] = [
    [0, 0.0122],
    [0.12, 0.0158],
    [0.45, 0.0188],
    [0.85, 0.0199],
    [1, 0.0196],
  ];
  const deep: readonly Vec2[] = [
    [0, 0.0088],
    [0.15, 0.0108],
    [0.5, 0.0118],
    [0.85, 0.0108],
    [1, 0.0098],
  ];
  return corded({
    from: x0 - 0.004,
    to: x1 + 0.002,
    ribs: 15,
    rows: ([90, 6, 2] as const)[lod],
    segments: ([22, 8, 4] as const)[lod],
    proud: 0.00125,
    section: (s) => [along(wide, s, true), along(deep, s, true)],
    // Fingers rub the edges and both ends through to the tan of the skin.
    rubbed: (s, side) => 0.3 + 0.7 * Math.max(1 - smooth01(Math.min(s - 0.03, 1 - s) / 0.1), side),
    lod,
  });
}

/** Half profile of the wheel, rim to centre: radius, half thickness. */
const WHEEL: readonly Vec2[] = [
  [0.0293, 0],
  [0.029, 0.0042],
  [0.0278, 0.0074],
  [0.0226, 0.0124],
  [0.0215, 0.0126],
  [0.0203, 0.0113],
  [0.0172, 0.0094],
  [0.0115, 0.0077],
  [0.0055, 0.007],
  [0, 0.0069],
];

export function pommel(rng: Rng, lod: Lod): Mesh {
  const seed = rng.int(1, 1e6);
  const segments = ([52, 14, 8] as const)[lod];
  const keep = (
    [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [1, 3, 6, 9],
      [1, 3, 9],
    ] as const
  )[lod];
  const half = keep.map((i): Vec2 => WHEEL[i] ?? [0, 0]);
  const profile: Vec2[] = [
    ...half.map(([r, z]): Vec2 => [r, -z]).reverse(),
    ...half.filter(([, z]) => z > 0),
  ];
  const { x } = HILT.pommel;
  let run = 0;
  const runs = profile.map(([r, z], i) => {
    const q = profile[i - 1] ?? [r, z];
    run += dmath.hypot(r - q[0], z - q[1]);
    return run;
  });
  // The hollow faces are ground straight across, the rim is filed round.
  const rows = (from: number, to: number, round: boolean): Stitch[][] =>
    profile.slice(from, to).map(([r, z], j) =>
      Array.from({ length: segments + 1 }, (_, k): Stitch => {
        const a = ((k % segments) / segments) * Math.PI * 2;
        const off = Math.min(a, Math.PI * 2 - a);
        // The hollow runs out in a small point towards the grip.
        const lip = lod === 0 && r > 0.019 && r < 0.023 ? 0.0016 * Math.max(0, 1 - off / 0.24) : 0;
        const dent =
          lod === 0 && r > 0.02 ? 0.00022 * wander((k % segments) * 0.01, 0.03, seed) : 0;
        const d = r + lip + dent;
        const p: Vec3 = [x + d * dmath.cos(a), d * dmath.sin(a), z];
        const m: Vec2 = round
          ? [(k / segments) * 0.18, runs[from + j] ?? 0]
          : [p[0] + 0.7, p[1] + 0.03];
        return { p, m };
      }),
    );
  const low = profile.findIndex(([r]) => r >= 0.0225);
  const high = profile.length - low;
  const wheel = merge([
    quilt(rows(0, low + 1, false)),
    quilt(rows(low, high, true)),
    quilt(rows(high - 1, profile.length, false)),
  ]);
  const peen = lod === 2 ? [] : [peenHead(lod)];
  const shade = tinted(merge([wheel, ...peen]), ([px, y, z]) => {
    const d = dmath.hypot(px - x, y) / HILT.pommel.r;
    const crisp = 1 - smooth01(Math.abs(d - 0.75) / 0.07);
    return (
      0.88 + 0.12 * crisp - 0.1 * (1 - smooth01(d / 0.5)) - 0.14 * (Math.abs(z) < 0.003 ? 1 : 0)
    );
  });
  return dressed(shade, { board: HILT_STEEL, hardAngle: lod === 0 ? 34 : 44, lod });
}

/** The end of the tang, hammered over the pommel. */
function peenHead(lod: Lod): Mesh {
  const n = lod === 0 ? 10 : 5;
  const { x, r } = HILT.pommel;
  const rows: Vec2[] = [
    [HILT.end, 0],
    [HILT.end, 0.55],
    [HILT.end + 0.0007, 0.95],
    [x - r + 0.0012, 1],
  ];
  return quilt(
    rows.map(([px, k]) =>
      Array.from({ length: n + 1 }, (_, i): Stitch => {
        const a = ((i % n) / n) * Math.PI * 2;
        const p: Vec3 = [px, 0.0046 * k * dmath.cos(a), 0.0033 * k * dmath.sin(a)];
        return { p, m: [p[2] + 0.2, p[1] + 0.02] };
      }),
    ),
  );
}
