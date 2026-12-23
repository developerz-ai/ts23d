// Where he wipes his hands: a glove dragged down the apron, dried mud on dark canvas. The apron has a corner
// every ten centimetres, too few to paint a hand on, so each smear is a sheet laid on its surface that fades
// into the apron's own colour at every edge. (Four thin strokes a hand looked like the scratches of claws.)

import {
  add,
  dmath,
  type Mesh,
  MeshBuilder,
  merge,
  scale,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface Wipe {
  /** Where the hand was laid on, its middle: across and up, metres. */
  readonly at: Vec2;
  /** The way it was dragged, degrees from straight down, positive to his left. */
  readonly drag: number;
  /** Length of the smear, metres. */
  readonly long: number;
  /** How much mud was on the hand: from 1 on it covers the cloth where the palm lay. */
  readonly mud: number;
}

/** His hands on the apron: down both flaps, the right one the muddier (it has the lower grip), and once
 *  across the bib. */
export const WIPES: readonly Wipe[] = [
  { at: [-0.1, 0.975], drag: -12, long: 0.21, mud: 1.5 },
  { at: [0.105, 0.965], drag: 14, long: 0.18, mud: 1.25 },
  { at: [-0.03, 1.29], drag: -34, long: 0.16, mud: 1.05 },
];

/** A smear is as wide as a glove. */
const HALF = 0.052;
/** Off the cloth: over its facets' edges, under what a gap check measures. */
const LIFT = 0.0018;
const ROWS = 5;
const COLUMNS = 6;

interface Hit {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly uv: Vec2;
  readonly color: Vec3;
}

/** The foremost point of `m` at (y, z), seen from the front; null beside it. */
function front(m: Mesh, y: number, z: number): Hit | null {
  let best: Hit | null = null;
  const vec = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    const [a, b, c] = [
      vec(m.positions, ids[0]),
      vec(m.positions, ids[1]),
      vec(m.positions, ids[2]),
    ];
    const area = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (area < 1e-9) continue; // edge-on, or it faces away
    const v = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / area;
    const w = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / area;
    const u = 1 - v - w;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    const blend = (f: (i: number) => number): number =>
      u * f(ids[0]) + v * f(ids[1]) + w * f(ids[2]);
    const mixed = (arr: Float32Array): Vec3 => [
      blend((i) => arr[i * 3] ?? 0),
      blend((i) => arr[i * 3 + 1] ?? 0),
      blend((i) => arr[i * 3 + 2] ?? 0),
    ];
    const p = mixed(m.positions);
    if (best && best.p[0] >= p[0]) continue;
    best = {
      p,
      n: mixed(m.normals),
      uv: [blend((i) => m.uvs[i * 2] ?? 0), blend((i) => m.uvs[i * 2 + 1] ?? 0)],
      color: mixed(m.colors),
    };
  }
  return best;
}

const soft = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** How thick the mud lies `t` down the smear and `a` across it (-1..1): laid on with the palm, dragged out,
 *  nothing at any edge, and the fingers only a soft ribbing in it. */
export function thickness(t: number, a: number): number {
  // The middle finger drags the farthest.
  const end = 1 - 0.28 * a * a;
  const down = soft(t / 0.3) * (1 - soft((t / end - 0.35) / 0.65));
  const ribs = 0.8 + 0.2 * dmath.cos((a + 0.1) * Math.PI * 3.2);
  return down * soft((1 - Math.abs(a)) / 0.55) * ribs;
}

/** `m` (the apron) with the wipes laid on its front in `color`. */
export function wiped(m: Mesh, wipes: readonly Wipe[], color: Vec3): Mesh {
  const b = new MeshBuilder();
  for (const w of wipes) {
    const turn = (w.drag * Math.PI) / 180;
    const way: Vec2 = [dmath.sin(turn), -dmath.cos(turn)];
    const rows = Array.from({ length: ROWS + 1 }, (_, i) => {
      const t = i / ROWS;
      return Array.from({ length: COLUMNS + 1 }, (_, j) => {
        const a = (2 * j) / COLUMNS - 1;
        const hit = front(
          m,
          w.at[0] + way[0] * w.long * t - way[1] * HALF * a,
          w.at[1] + way[1] * w.long * t + way[0] * HALF * a,
        );
        if (!hit) return null;
        const k = Math.min(1, w.mud * thickness(t, a));
        const c = add(scale(hit.color, 1 - k), scale(color, k));
        return b.vertex({ p: add(hit.p, [LIFT, 0, 0]), n: hit.n, uv: hit.uv, color: c });
      });
    });
    for (let i = 0; i < ROWS; i++)
      for (let j = 0; j < COLUMNS; j++) {
        const [p, q] = [rows[i]?.[j], rows[i]?.[j + 1]];
        const [r, s] = [rows[i + 1]?.[j], rows[i + 1]?.[j + 1]];
        // A smear that runs off the cloth ends at its edge.
        if (p == null || q == null || r == null || s == null) continue;
        b.quad(p, r, s, q);
      }
  }
  const marks = b.build();
  return marks.indices.length ? merge([m, marks]) : m;
}
