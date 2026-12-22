// Mapping onto the trim sheet at true scale. A row of the sheet cannot repeat upwards (the next
// material sits there), so a face taller than its row has to be cut where the row ends.

import {
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type StripId,
  stripRect,
  type UvRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Several sheet rows that continue each other: `rows.length * band` metres of one surface. */
export interface Board {
  readonly rows: readonly StripId[];
  /** Metres one row covers across the grain. */
  readonly band: number;
}

/**
 * The painter copies the edge texels over the outer eighth of every row, so mips never read the next
 * material. Only the part between those margins shows what was painted: ours is painted to fit.
 */
export const MARGIN = 1 / 8;

/** `u` metres along and fraction `f` up the usable part of a row. */
export const rowUv = (r: UvRect, u: number, f: number): Vec2 => [
  r.u0 + (u / r.metres) * (r.u1 - r.u0),
  r.v0 + (MARGIN + (1 - 2 * MARGIN) * Math.min(1, Math.max(0, f))) * (r.v1 - r.v0),
];

interface Corner {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly c: Vec3;
  /** Metres along and across the row. */
  readonly m: Vec2;
}

const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Closer than this to a cut is on it: a cut through a corner must not lose the corner. */
const ON = 1e-7;

/** The part of a convex polygon on one side of `m[1] = at`. */
function side(poly: readonly Corner[], at: number, above: boolean): Corner[] {
  const over = (c: Corner): number => (above ? c.m[1] - at : at - c.m[1]);
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const [da, db] = [over(a), over(b)];
    const kept = da >= -ON ? [a] : [];
    if (Math.abs(da) <= ON || Math.abs(db) <= ON || da > 0 === db > 0) return kept;
    const t = da / (da - db);
    const m: Vec2 = [a.m[0] + (b.m[0] - a.m[0]) * t, at];
    return [...kept, { p: mix3(a.p, b.p, t), n: mix3(a.n, b.n, t), c: mix3(a.c, b.c, t), m }];
  });
}

/**
 * `mesh` mapped again onto a board: `metres` says how far along and across it each point lies (from
 * its face normal or its own UV), and every triangle is cut where a row ends. A one-row board
 * turns every other course upside down, so what meets at a cut is the same line of texels; a board
 * of several rows runs through them and, painted to repeat, straight on into the first again.
 * `spread` enlarges the texture along and across the board for far LODs, so there are fewer cuts:
 * both alike, or the grain smears; across only where marks are painted at their own place along it.
 */
export function cutToBoard(
  mesh: Mesh,
  board: Board,
  metres: (p: Vec3, faceNormal: Vec3, own: Vec2) => Vec2,
  spread: Vec2 = [1, 1],
): Mesh {
  const b = new MeshBuilder();
  const band = board.band * spread[1];
  const count = board.rows.length;
  const used = new Set<StripId>();
  const read = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => mesh.indices[t + k] ?? 0);
    const [p, q, s] = ids.map((i) => read(mesh.positions, i)) as [Vec3, Vec3, Vec3];
    const e: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const f: Vec3 = [s[0] - p[0], s[1] - p[1], s[2] - p[2]];
    const face: Vec3 = [
      e[1] * f[2] - e[2] * f[1],
      e[2] * f[0] - e[0] * f[2],
      e[0] * f[1] - e[1] * f[0],
    ];
    const poly = ids.map((i): Corner => {
      const at = read(mesh.positions, i);
      const own: Vec2 = [mesh.uvs[i * 2] ?? 0, mesh.uvs[i * 2 + 1] ?? 0];
      const m = metres(at, face, own);
      return { p: at, n: read(mesh.normals, i), c: read(mesh.colors, i), m };
    });
    const vs = poly.map((c) => c.m[1]);
    const first = Math.floor(Math.min(...vs) / band + 1e-6);
    const last = Math.ceil(Math.max(...vs) / band - 1e-6);
    // Picking is coarser than the cuts on a wide row: a face it finds in one row is taken whole, or one
    // that lies just under a border is missed by the row below and cut away in the row above.
    const whole = last <= first + 1;
    for (let k = first; k < Math.max(last, first + 1); k++) {
      const strip = board.rows[((k % count) + count) % count] ?? 'plain';
      used.add(strip);
      const r = stripRect(strip);
      const cut = whole ? poly : side(side(poly, k * band, true), (k + 1) * band, false);
      const verts = cut.map((c) => {
        const f = c.m[1] / band - k;
        const uv = rowUv(r, c.m[0] / spread[0], count === 1 && k % 2 !== 0 ? 1 - f : f);
        return b.vertex({ p: c.p, n: c.n, uv, color: c.c });
      });
      for (let i = 1; i + 1 < verts.length; i++)
        b.tri(verts[0] ?? 0, verts[i] ?? 0, verts[i + 1] ?? 0);
    }
  }
  return mappedOnto(b.build(), ...used);
}
