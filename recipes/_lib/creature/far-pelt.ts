// The coat painted on the far mesh, where no triangle is left for hair: overlapping locks that lie back
// along the body and down the legs. Its map runs along the animal and round it, from the spine down to the
// belly, so it has no seam and never folds. (Mapped flat from each side on a mirrored band, one far
// triangle spanned several bands, and a flank was upright streaks.) Vertices and triangles stay as they are.

import {
  type Bones,
  dmath,
  type Mesh,
  mappedOnto,
  type StripId,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { smooth, Tile } from '../surface/noise.ts';
import { rowUv } from '../surface/sheet-map.ts';
import { sheetRow } from '../surface/sheet-row.ts';
import { sleevesOf } from './far-limbs.ts';

/** The row in its own unit, half the girth of the trunk: a lock grows with the animal that wears it. */
const SPAN = 12;
/** The row's two stretches: locks to 8, for trunk and head, whose middle is laid at 4; then strands. */
const [LOCKS, STRANDS] = [4, 9.2] as const;
const tile = new Tile(SPAN, 1);
const [LONG, BROAD] = [0.34, 0.075];

/** The near skin's (`fur_neutral`): rougher, a dark animal went darker still at the switch. */
const ROUGH = 0.7;

/** How far down a lock a point lies, root 0 → tip 1: the lock on top, whose tip is nearest. */
const lockAt = (x: number, y: number): number =>
  tile.stamps(x, y, 0.17, 0.11, 61, (dx, dy, r) => {
    const s = (LONG / 2 - dx) / (LONG * (0.8 + 0.4 * r[0]));
    const half = BROAD * (0.85 + 0.4 * r[1]) * (1 - 0.85 * s * s);
    return s < 0 || s > 1 || Math.abs(dy) > half ? 0 : s;
  });

export const PELT: StripId = sheetRow({
  id: 'wild_pelt',
  row: 1,
  span: SPAN,
  band: 1,
  depth: 0.03,
  ramp: [
    [0, '#c8c8c8'],
    [1, '#ffffff'],
  ],
  stains: ['#808080', '#ffffff'],
  description: 'A far animal’s coat: locks lying toward the start of the row (vertex = the coat)',
  at: (x, y) => {
    const strand = tile.fbm(x, y, 0.5, 0.045, 7, 1);
    // Short hair shows no locks. (With them, their tips were dark dashes down a leg, a birch's bark.)
    if (x > 8.3 && x < 11.7)
      return { h: 0.5 + 0.3 * strand, tone: 0.55 + 0.4 * strand, a: 0, b: 0, rough: ROUGH };
    const s = lockAt(x, y);
    return {
      h: 0.2 + 0.7 * s + 0.1 * strand,
      // A tip is lit and lies in front of the next lock's shaded root.
      tone: 0.3 + 0.45 * smooth(0, 0.9, s) + 0.18 * strand,
      a: 0,
      b: 0,
      rough: ROUGH,
    };
  },
});

/** Metres that the row's width stands for on an animal: from its spine round to its belly. */
export const peltBand = (b: Pick<Bones, 'height'>): number => 0.63 * b.height;

/** Hair on legs and head is shorter: so many of its locks go into one of the trunk's.  */
const SHORT = 2.6;

/** Height of the body's middle at `x`: its trunk, neck and tail, each mass by its size and nearness. */
function axisOf(b: Bones): (x: number) => number {
  const masses = [
    ...b.trunk.map(({ at, r }) => ({ x: at[0], z: at[2], w: r[0] * r[1] * r[2] })),
    ...[...b.neck, ...b.tail].map(({ at, r }) => ({ x: at[0], z: at[2], w: dmath.pow(r, 3) })),
  ];
  const near = 0.22 * b.height;
  return (x) => {
    let [sum, all] = [0, 1e-12];
    for (const m of masses) {
      const d = (x - m.x) / near;
      const w = (m.w + 1e-9) * dmath.exp(-0.5 * d * d);
      sum += w * m.z;
      all += w;
    }
    return sum / all;
  };
}

/** Where on the row a point lies: metres along the lie of the hair, and 0..1 across. */
type Spot = readonly [along: number, across: number];

/** Round an axis that runs along x at height `mid`: 0 on top, 1 underneath, the same on both sides. The
 *  ends of a body are caps, crossed from the rim to the middle: there the way along turns inward. */
function round(p: Vec3, mid: number, ends: readonly [rear: number, front: number]): Spot {
  const [y, z] = [Math.abs(p[1]), p[2] - mid];
  const r = dmath.hypot(y, z);
  const end = 2 * smooth(ends[0], ends[1], p[0]) - 1;
  return [p[0] - r * end, dmath.atan2(y, z) / Math.PI];
}

/** `m` with every vertex on the row at the spot `where` gives it. */
function onRow(m: Mesh, band: number, where: (p: Vec3, v: number) => Spot): Mesh {
  const rect = stripRect(PELT);
  const uvs = new Float32Array(m.uvs.length);
  for (let v = 0; v < uvs.length / 2; v++) {
    const at = (k: 0 | 1 | 2): number => m.positions[v * 3 + k] ?? 0;
    const [along, across] = where([at(0), at(1), at(2)], v);
    uvs.set(rowUv(rect, along / band, across), v * 2);
  }
  const { mapped: _, ...bare } = m;
  return mappedOnto({ ...bare, uvs }, PELT);
}

/** A far body in its coat: the trunk with neck and tail, and each leg round its own axis. */
export function peltBody(m: Mesh, b: Bones): Mesh {
  const band = peltBand(b);
  const mid = axisOf(b);
  const xs = b.trunk.flatMap(({ at, r }) => [at[0] - r[0], at[0] + r[0]]);
  const ends = [Math.min(...xs), Math.max(...xs)] as const;
  const RING = 8;
  // Of every vertex on a leg, the middle of its ring.
  const heart = new Map<number, Vec3>();
  for (const { first, rings } of sleevesOf(m))
    for (let k = 0; k < rings; k++) {
      const ids = Array.from({ length: RING }, (_, i) => first + k * RING + i);
      const mean = (c: 0 | 1 | 2): number =>
        ids.reduce((s, v) => s + (m.positions[v * 3 + c] ?? 0) / RING, 0);
      const c: Vec3 = [mean(0), mean(1), mean(2)];
      for (const v of ids) heart.set(v, c);
    }
  return onRow(m, band, (p, v) => {
    const c = heart.get(v);
    if (!c) {
      const [along, across] = round(p, mid(p[0]), ends);
      return [LOCKS * band + along, across];
    }
    const [x, y] = [p[0] - c[0], Math.abs(p[1] - c[1])];
    const share = Math.min(1, (SHORT * Math.PI * dmath.hypot(x, y)) / band);
    return [STRANDS * band + p[2], 0.5 + (dmath.atan2(y, x) / Math.PI - 0.5) * share];
  });
}

/** A far head in its coat; `level` turns a point of its part level, nose to +x. */
export function peltHead(m: Mesh, b: Bones, level: (p: Vec3) => Vec3): Mesh {
  const band = peltBand(b);
  const { length, height } = b.head;
  const share = Math.min(1, (SHORT * Math.PI * height * 0.5) / band);
  return onRow(m, band, (p) => {
    const [along, across] = round(level(p), 0, [-0.1 * length, length]);
    return [LOCKS * band + SHORT * along, 0.5 + (across - 0.5) * share];
  });
}
