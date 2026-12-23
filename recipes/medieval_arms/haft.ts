// The axe's haft: riven ash, oval so the hand knows where the edge is, a swell at the foot so it
// stays there, wedged in the eye, bound with leather where the opponent's haft would strike it.
// Along X with the middle of the hand at the origin; the edge will be at −Y.

import { box, dmath, type Mesh, merge, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { ASH } from './materials.ts';
import { along, cap, dressed, quilt, type Stitch, smooth01, tinted } from './shape.ts';
import { corded } from './wrap.ts';

const LENGTH = 0.8;
export const HAFT = { foot: -0.13, top: -0.13 + LENGTH, eye: -0.13 + LENGTH - 0.036 } as const;

type Lod = 0 | 1 | 2;

/** Half width (towards the edge) and half thickness along the haft. */
const WIDE: readonly Vec2[] = [
  [0, 0.0162],
  [0.012, 0.0186],
  [0.035, 0.0184],
  [0.08, 0.0158],
  [0.2, 0.0152],
  [0.45, 0.0158],
  [0.68, 0.0166],
  [0.735, 0.0152],
  [LENGTH, 0.0147],
];
const DEEP: readonly Vec2[] = [
  [0, 0.0112],
  [0.012, 0.0136],
  [0.035, 0.0134],
  [0.08, 0.0114],
  [0.2, 0.011],
  [0.45, 0.0114],
  [0.68, 0.0122],
  [0.735, 0.0121],
  [LENGTH, 0.0117],
];

/** Nobody planes a riven stick straight: it wanders 4 mm and is true where hand and head sit. */
const centre = (x: number): number => {
  const s = (x - HAFT.foot) / LENGTH;
  return 0.0042 * dmath.sin(s * Math.PI) * dmath.sin(s * Math.PI * 2 + 0.5);
};

/** The leather binding, from the foot. */
const BIND = [0.63, 0.7] as const;

/** What a stretch of ash comes to at `d` from the foot and `y` off its middle: dark and shiny from the
 *  hand, darker still under the head where oil and rust gather, darkest on the end grain. */
function worn(d: number, y: number): Vec3 {
  const hand = smooth01((d - 0.03) / 0.05) * (1 - smooth01((d - 0.2) / 0.12));
  const head = smooth01((d - 0.66) / 0.08);
  const end = Math.min(d, LENGTH - d) < 1e-4 ? 0.35 : 0;
  const k = 0.96 - 0.42 * hand - 0.4 * head - end + 1.5 * Math.abs(y) * (1 - hand);
  return [k, k * (1 - 0.1 * hand), k * (1 - 0.18 * hand)];
}

/** Rings of the far haft, from the foot. */
const FAR_RINGS = [0, 0.04, 0.09, LENGTH] as const;
/** The far haft is a ring in the swell, one in the hand and then none up to the head: each wears the mean
 *  of the wood it stands for, half-way to the next, with the leather that is not drawn in it. */
function farWorn(d: number): Vec3 {
  const i = FAR_RINGS.findIndex((r) => Math.abs(r - d) < 1e-4);
  const ring = (k: number): number =>
    FAR_RINGS[Math.min(FAR_RINGS.length - 1, Math.max(0, k))] ?? 0;
  const [from, to] = [(ring(i - 1) + ring(i)) / 2, Math.min(0.735, (ring(i) + ring(i + 1)) / 2)];
  const sum = [0, 0, 0];
  const n = 24;
  for (let k = 0; k < n; k++) {
    const at = from + ((to - from) * (k + 0.5)) / n;
    const bound = at > BIND[0] && at < BIND[1] ? 0.33 : 1;
    worn(at, 0.008).forEach((c, q) => {
      sum[q] = (sum[q] ?? 0) + (c * bound) / n;
    });
  }
  return [sum[0] ?? 0, sum[1] ?? 0, sum[2] ?? 0];
}

function wood(lod: Lod): Mesh {
  const at = (
    [
      [
        0,
        0.0025,
        0.007,
        0.014,
        0.024,
        0.036,
        0.05,
        0.065,
        0.082,
        0.11,
        0.15,
        0.2,
        0.26,
        0.32,
        0.38,
        0.44,
        0.5,
        0.56,
        0.62,
        0.68,
        0.735,
        0.797,
        LENGTH,
      ],
      [0, 0.014, 0.04, 0.085, 0.3, 0.5, 0.68, LENGTH],
      FAR_RINGS,
    ] as const
  )[lod];
  const n = ([18, 8, 5] as const)[lod];
  const rows = at.map((d): Stitch[] => {
    const x = HAFT.foot + d;
    const soft = lod === 0 ? 1 - 0.09 * Math.max(0, 1 - Math.min(d, LENGTH - d) / 0.0025) : 1;
    let run = 0;
    const pts = Array.from({ length: n + 1 }, (_, k): Vec3 => {
      const a = ((k % n) / n) * Math.PI * 2;
      const w = along(WIDE, d, true) * soft;
      const h = along(DEEP, d, true) * soft;
      // Drawknife facets left on the long faces.
      const flat = 1 - 0.035 * Math.abs(dmath.sin(a * 2));
      return [x, centre(x) + w * flat * dmath.cos(a), h * flat * dmath.sin(a)];
    });
    // Mirrored about the plane of the edge: grain meets itself on both narrow sides.
    return pts.map((p, k) => {
      const q = pts[k - 1];
      const step = q ? dmath.hypot(p[1] - q[1], p[2] - q[2]) : 0;
      run += k <= n / 2 ? step : -step;
      return { p, m: [d + (k <= n / 2 ? 0 : 0.0007), run] };
    });
  });
  const ringOf = (i: number): Vec3[] => (rows.at(i) ?? []).slice(0, n).map((s) => s.p);
  const across = (p: Vec3): Vec2 => [p[1] + 0.7, p[2] + 0.02];
  const mesh = merge([quilt(rows), cap(ringOf(-1), across), cap(ringOf(0).reverse(), across)]);
  return tinted(mesh, ([x, y]) => {
    const d = x - HAFT.foot;
    return lod === 2 ? farWorn(d) : worn(d, y);
  });
}

export function haft(lod: Lod): Mesh {
  const stick = dressed(wood(lod), { board: ASH, hardAngle: 50, lod });
  if (lod === 2) return stick;
  const wrap = corded({
    from: HAFT.foot + BIND[0],
    to: HAFT.foot + BIND[1],
    ribs: 11,
    rows: lod === 0 ? 55 : 2,
    segments: lod === 0 ? 16 : 8,
    proud: 0.0012,
    centre,
    section: (s) => {
      const d = BIND[0] + (BIND[1] - BIND[0]) * s;
      return [along(WIDE, d, true) + 0.0012, along(DEEP, d, true) + 0.0012];
    },
    rubbed: (_s, side) => 0.15 + 0.6 * side,
    lod,
  });
  if (lod === 1) return merge([stick, wrap]);
  // The wedge that spreads the wood in the eye, driven in flush and a hair proud.
  const wedge = tinted(
    box({
      size: [0.004, 0.0245, 0.0032],
      at: [HAFT.top - 0.0008, centre(HAFT.top), 0],
      color: [1, 1, 1],
    }),
    () => [0.62, 0.55, 0.47],
  );
  return merge([
    stick,
    wrap,
    dressed(wedge, {
      board: ASH,
      hardAngle: 40,
      lod,
      metres: (p) => [p[1], p[2] + p[0] * 0.1 + 0.02],
    }),
  ]);
}
