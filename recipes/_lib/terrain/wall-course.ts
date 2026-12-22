// One layer of a cut side: the strip of wall between two contact lines, at the true scale of its texture.
// A contact ends where it comes to the soil or the foot of the block, and that is seldom at a column.

import {
  type CustomStripId,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import type { Foot } from './soil-feet.ts';
import { STRIP_INSET } from './strip-inset.ts';

/** Fold-free hash 0..1 of two small integers, for the course's place in the texture. */
export const pick = (a: number, b: number): number => {
  let h = Math.imul(a + 11, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** One wall column: its plan position, distance along the wall, and heights top to bottom. */
export interface Column extends Foot {
  readonly at: readonly [number, number];
  readonly run: number;
  /** Bottom of the fill, m. */
  readonly rock: number;
  readonly foot: number;
}

/** Where a course sits in its texture row (0..1 up) and the metres the row stands for. */
export type Row = readonly [number, number];

/** U and V on a wall strip for a point `along` the wall and `up` metres over its course's base. */
export function wallUv(strip: CustomStripId, along: number, up: number, [v0, metres]: Row): Vec2 {
  const r = stripRect(strip);
  const f = Math.min(1, Math.max(0, v0 + up / metres));
  return [
    r.u0 + (along / 1280) * (r.u1 - r.u0),
    r.v0 + (r.v1 - r.v0) * (STRIP_INSET + f * (1 - 2 * STRIP_INSET)),
  ];
}

/** Darker toward the foot of the block: daylight reaches less of a deep cut. */
const depthTone = (z: number, base: number, top: number): number =>
  0.72 + 0.28 * Math.min(1, Math.max(0, (z - base) / Math.max(1, top - base)));

/** Where a course runs at a column: its lower and upper contact, and what of the wall is there for it. */
export interface Band {
  readonly lo: number;
  readonly hi: number;
  readonly floor: number;
  readonly roof: number;
}

/** Which of a course's contacts are cut where they leave the wall, and not bent to the next column. */
export type Sharp = Readonly<Record<'lo' | 'hi', boolean>>;

/** Where between two columns (0..1) a sharp contact runs out at the wall's floor or roof. */
function ends(p: Band, q: Band, sharp: Sharp): number[] {
  const out: number[] = [];
  for (const contact of ['lo', 'hi'] as const)
    if (sharp[contact])
      for (const edge of ['floor', 'roof'] as const) {
        const [from, to] = [p[contact] - p[edge], q[contact] - q[edge]];
        if (from * to < 0) out.push(from / (from - to));
      }
  return out.sort((x, y) => x - y);
}

/** One strip of wall between two contacts, cut off where they leave the wall. */
export function course(
  columns: readonly Column[],
  n: Vec3,
  strip: CustomStripId,
  color: Vec3,
  row: Row,
  salt: number,
  band: (c: Column) => Band,
  sharp: Sharp = { lo: false, hi: false },
): Mesh {
  const b = new MeshBuilder();
  const shift = 1280 * pick(salt, 17);
  /** The strip's edges at `t` of the way from one column to the next. */
  const station = (i: number, t: number): { lo: number; hi: number; a: number; b: number } => {
    const [c, d] = [columns[i], columns[i + 1] ?? columns[i]];
    if (!c || !d) throw new RangeError(`strata: no wall column ${i}`);
    const mix = (x: number, y: number): number => (t === 0 ? x : x + (y - x) * t);
    const [p, q] = [band(c), band(d)];
    const [floor, roof, from] = [mix(p.floor, q.floor), mix(p.roof, q.roof), mix(p.lo, q.lo)];
    const vertex = (z: number): number => {
      const k = depthTone(z, 0, 500);
      return b.vertex({
        p: [mix(c.at[0], d.at[0]), mix(c.at[1], d.at[1]), z],
        n,
        uv: wallUv(strip, mix(c.run, d.run) + shift, z - from, row),
        color: [color[0] * k, color[1] * k, color[2] * k],
      });
    };
    const clip = (z: number): number => Math.min(roof, Math.max(floor, z));
    const [lo, hi] = [clip(from), clip(mix(p.hi, q.hi))];
    return { lo, hi, a: vertex(lo), b: vertex(hi) };
  };
  const stations = columns.flatMap((c, i) => {
    const next = columns[i + 1];
    return [0, ...(next ? ends(band(c), band(next), sharp) : [])].map((t) => station(i, t));
  });
  // Where a course has run out, its two edges meet in one point: one triangle, not two.
  const open = (e: { lo: number; hi: number }): boolean => Math.fround(e.hi) > Math.fround(e.lo);
  for (let i = 0; i + 1 < stations.length; i++) {
    const [p, q] = [stations[i], stations[i + 1]];
    if (!p || !q) continue;
    const [left, right] = [open(p), open(q)];
    if (right) b.tri(p.a, q.a, q.b);
    if (left) b.tri(p.a, right ? q.b : q.a, p.b);
  }
  return mappedOnto(b.build(), strip);
}
