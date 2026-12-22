// The skirt of a coat as hanging cloth: gathered under the belt, it falls in rounded folds with sharp
// valleys that deepen toward an uneven hem, hollow between the legs, open in a vent on either side.
// `drape` lays a piece of cloth on the same folds, so an apron falls with the coat and does not stand
// off it as a board.

import {
  add,
  cross,
  dmath,
  dot,
  type Lod,
  type Mesh,
  MeshBuilder,
  merge,
  normalize,
  scale,
  spanOf,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { onRing, type Placed, type Surface } from './limb.ts';
import { framedOn, ringAt } from './panel.ts';
import { SEG } from './style.ts';

/** How far a fold swings in and out at the hem (m): half its depth. */
export const FOLD = 0.024;
/** Pleats gathered into the belt, all the way round. */
const PLEATS = 12;
/** Where the side vents are (0 = front, π/2 = outside) and how far down they start. */
const VENT = 1.8;

/** Uneven pleats that wander a little on their way down: the phase at angle `a`, whole at a valley. */
const phase = (a: number, t: number): number => {
  const uneven = 0.45 + 0.16 * dmath.sin(2 * a + 2.2) + 0.1 * dmath.sin(3 * a + 0.4);
  return ((a + uneven + 0.1 * t * dmath.sin(a)) * PLEATS) / (2 * Math.PI);
};

/** The fold at angle `a`, `t` down from the belt: −1 in a valley … 1 on a crest. */
export function foldAt(a: number, t: number): number {
  // Broad crests, narrow valleys: cloth lies calm between its folds. No two hang alike.
  const pleat = 2 * dmath.pow(Math.abs(dmath.sin(Math.PI * phase(a, t))), 0.55) - 1;
  return pleat * (0.72 + 0.28 * dmath.sin(3 * a + 5.5));
}

/** Angles to put a piece's columns at: its ends, every valley between them, and even steps between. */
function columns([a0, a1]: readonly [number, number], cols: number): number[] {
  const knots = [a0];
  const n = 400;
  for (let i = 1; i < n; i++) {
    const [p, q] = [i - 1, i].map((k) => a0 + ((a1 - a0) * k) / n) as [number, number];
    const whole = Math.floor(phase(q, 0.6)) !== Math.floor(phase(p, 0.6));
    // (A valley hard against an end is that end's.)
    if (whole && q - (knots.at(-1) ?? a0) > 0.08 && a1 - q > 0.08) knots.push(q);
  }
  knots.push(a1);
  const each = Math.max(1, Math.round(cols / (knots.length - 1)));
  return knots.flatMap((k, i) => {
    const next = knots[i + 1];
    return next === undefined
      ? [k]
      : Array.from({ length: each }, (_, j) => k + ((next - k) * j) / each);
  });
}

export interface DrapeOptions {
  readonly lod: Lod;
  /** The coat's surface and the metres along it of the belt and of the hem (under the belt). */
  readonly on: Surface;
  readonly belt: number;
  readonly hem: number;
  /** The piece: from angle to angle, and its two ends as shares of the way down. */
  readonly round: readonly [number, number];
  readonly down?: readonly [number, number];
  /** How much its two sides close in by the hem (rad): an apron's legs part. */
  readonly part?: readonly [number, number];
  /** Metres proud of the coat. */
  readonly lift: number;
  /** Share of the coat's folds it takes: 1 (default) thin cloth, less for stiff canvas or hide. */
  readonly soft?: number;
  readonly rows: number;
  /** About how many columns: they fall on the folds' valleys. */
  readonly cols: number;
  readonly color: Vec3;
}

/** One piece of hanging cloth: its outside, its side edges and hem turned in. */
export function drape(o: DrapeOptions): Mesh {
  const placed = framedOn(o.on);
  const [d0, d1] = o.down ?? [0, 1];
  const [p0, p1] = o.part ?? [0, 0];
  const angles = columns(o.round, o.cols);
  const cols = angles.length - 1;
  const at = (r: number, c: number, inward = 0): Vec3 => {
    const t = d0 + ((d1 - d0) * r) / o.rows;
    const a = angles[c] ?? 0;
    const s = (a - o.round[0]) / (o.round[1] - o.round[0]);
    return hang(placed, o, a + (p0 + (p1 - p0) * s) * t, t, o.lift - inward);
  };
  const b = new MeshBuilder();
  const rect = stripRect('plain');
  const sheet = (
    rows: number,
    cols: number,
    p: (r: number, c: number) => Vec3,
    out: Vec3 | null,
  ): void => {
    const ids: number[][] = [];
    for (let r = 0; r <= rows; r++) {
      let u = 0;
      ids.push(
        Array.from({ length: cols + 1 }, (_, c) => {
          const here = p(r, c);
          if (c > 0) u += dmath.hypot(...sub(here, p(r, c - 1)));
          const across = sub(p(r, Math.min(cols, c + 1)), p(r, Math.max(0, c - 1)));
          const along = sub(p(Math.min(rows, r + 1), c), p(Math.max(0, r - 1), c));
          const n = normalize(cross(along, across));
          const v = 0.02 + (0.9 * r) / Math.max(rows, 1);
          return b.vertex({
            p: here,
            n: out && dot(n, out) < 0 ? scale(n, -1) : n,
            uv: [rect.u0 + u / spanOf('plain'), rect.v0 + v * (rect.v1 - rect.v0)],
            color: o.color,
          });
        }),
      );
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const q = [ids[r]?.[c], ids[r + 1]?.[c], ids[r + 1]?.[c + 1], ids[r]?.[c + 1]].map(
          (i) => i ?? 0,
        ) as [number, number, number, number];
        const n = cross(sub(p(r + 1, c), p(r, c)), sub(p(r, c + 1), p(r, c)));
        if (out && dot(n, out) < 0) b.quad(q[0], q[3], q[2], q[1]);
        else b.quad(...q);
      }
  };
  sheet(o.rows, cols, at, null);
  // Cloth has a thickness: the hem and the two sides turn in.
  const thick = o.lod === 0 ? 0.012 : 0.02;
  const side = (c: number): Vec3 => sub(at(o.rows, c), at(o.rows, c === 0 ? 1 : c - 1));
  sheet(cols, 1, (r, c) => at(o.rows, r, c * thick), [0, 0, -1]);
  for (const c of [0, cols]) sheet(o.rows, 1, (r, k) => at(r, c, k * thick), side(c));
  return b.build();
}

/** Where the cloth hangs at angle `a`, `t` of the way from belt to hem. */
function hang(
  placed: readonly Placed[],
  o: Pick<DrapeOptions, 'belt' | 'hem' | 'soft'>,
  a: number,
  t: number,
  lift: number,
): Vec3 {
  const f = foldAt(a, t) * (o.soft ?? 1);
  const lower = dmath.pow(t, 0.7);
  // Between the legs nothing holds the cloth out.
  const between = (c: number): number => {
    const d = dmath.atan2(dmath.sin(a - c), dmath.cos(a - c)) / 0.34;
    return dmath.exp(-d * d);
  };
  const out = lift + f * (0.003 + FOLD * lower) - 0.02 * t * (between(0) + between(Math.PI));
  const p = onRing(ringAt(placed, o.belt + (o.hem - o.belt) * t), a, out);
  // A crest hangs lower than a valley, and no hem is level.
  const dip = t * t * t * (0.006 * f + 0.012 * dmath.sin(2 * a + 0.7));
  return add(p, [0, 0, -dip]);
}

/** The whole skirt: a front that laps over the back at each side vent, closed under the hem. */
export function skirt(o: Pick<DrapeOptions, 'lod' | 'on' | 'belt' | 'hem' | 'color'>): Mesh {
  const piece = (round: readonly [number, number], lift: number, cols: number): Mesh =>
    drape({ ...o, round, lift, rows: SEG(o.lod, 4, 2, 1), cols });
  const lap = 0.16;
  const lining = under(o);
  return merge([
    piece([-VENT, VENT], 0.007, SEG(o.lod, 24, 12, 6)),
    piece([VENT - lap, 2 * Math.PI - VENT + lap], -0.002, SEG(o.lod, 17, 9, 6)),
    lining,
  ]);
}

/** What closes the skirt from below: a shaded lining drawn up between the legs. */
function under(o: Pick<DrapeOptions, 'lod' | 'on' | 'belt' | 'hem' | 'color'>): Mesh {
  const placed = framedOn(o.on);
  const n = SEG(o.lod, 16, 10, 6);
  const b = new MeshBuilder();
  const rect = stripRect('plain');
  const dark = scale(o.color, 0.4);
  const n0: Vec3 = [0, 0, -1];
  const uv = (a: number, v: number): [number, number] => [
    rect.u0 + a / 8,
    rect.v0 + v * (rect.v1 - rect.v0),
  ];
  const mid = b.vertex({
    p: add(ringAt(placed, o.hem).s.at, [0, 0, 0.06]),
    n: n0,
    uv: uv(0, 0.5),
    color: dark,
  });
  const rim = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return b.vertex({ p: hang(placed, o, a, 0.97, -0.012), n: n0, uv: uv(a, 0.2), color: dark });
  });
  for (let i = 0; i < n; i++) b.tri(mid, rim[i + 1] ?? 0, rim[i] ?? 0);
  return b.build();
}

/** Cloth on the skirt with its valleys darkened: at a figure's size the light alone loses them. */
export function shadeFolds(m: Mesh): Mesh {
  const colors = m.colors.slice();
  for (let v = 0; v < colors.length; v += 3) {
    const [x, y, z] = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    if (z > 1) continue;
    const t = Math.min(1, (1 - z) / 0.28);
    const deep = Math.max(0, -foldAt(dmath.atan2(y, x), t));
    const k = 1.05 - 0.85 * deep * dmath.pow(t, 0.35);
    for (let c = 0; c < 3; c++) colors[v + c] = (colors[v + c] ?? 0) * k;
  }
  return { ...m, colors };
}
