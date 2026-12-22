// Ore veins: the fracture faces that are filled, drawn where they cut the surface. Each rock
// triangle the vein crosses is clipped to the band between its two walls, so a vein has a clean edge
// at any mesh density. (Painted into vertex colours 20 cm apart it was an orange smear.) The band
// swells, pinches out and starts again along the crack.

import {
  cross,
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  sub,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { trueBand } from '../_lib/terrain/strip-inset.ts';
import type { FractureNetwork } from './fractures.ts';
import { ORE } from './regolith.ts';

interface Corner {
  readonly p: Vec3;
  readonly n: Vec3;
  /** Two distances to each vein that crosses the triangle, over the vein's half-width there: to its
   * face, signed, and past the face's end, where a third block begins. Vein v is where |s[2v]| ≤ 1
   * and s[2v + 1] ≤ 1. */
  readonly s: readonly number[];
}

const between = (a: Corner, b: Corner, k: number, wall: number): Corner => {
  const [from, to] = [a.s[k] ?? 0, b.s[k] ?? 0];
  const t = (wall - from) / (to - from);
  const mix = (u: Vec3, v: Vec3): Vec3 => [
    u[0] + (v[0] - u[0]) * t,
    u[1] + (v[1] - u[1]) * t,
    u[2] + (v[2] - u[2]) * t,
  ];
  const n = mix(a.n, b.n);
  const l = dmath.norm(n) || 1;
  return {
    p: mix(a.p, b.p),
    n: [n[0] / l, n[1] / l, n[2] / l],
    s: a.s.map((v, i) => v + ((b.s[i] ?? 0) - v) * t),
  };
};

/** The part of a polygon where s[k] · `wall` ≤ `at`: `wall` is the side (±1), `at` how far out it stands. */
export function clip(poly: readonly Corner[], k: number, wall: 1 | -1, at = 1): Corner[] {
  /** How far a corner is past the wall: one that lies on it is kept, and is no crossing. */
  const past = (c: Corner): number => (c.s[k] ?? 0) * wall - at;
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const out = past(a) <= 0 ? [a] : [];
    return past(a) * past(b) < 0 ? [...out, between(a, b, k, wall * at)] : out;
  });
}

/** What a polygon has outside vein `v`'s band, in convex pieces: two veins that meet on one triangle
 * would else be drawn over each other, at one height. */
export function outsideVein(poly: readonly Corner[], v: number): Corner[][] {
  const out: Corner[][] = [];
  let rest: readonly Corner[] = poly;
  for (const [k, wall] of [
    [2 * v, 1],
    [2 * v, -1],
    [2 * v + 1, 1],
  ] as const) {
    out.push(clip(rest, k, wall === 1 ? -1 : 1, -1));
    rest = clip(rest, k, wall);
  }
  return out.filter((piece) => piece.length >= 3);
}

/**
 * The veins on a rock mesh: `width` is the widest half-width, m; `tint` the ore's colour at a
 * point, `edge` 0 in the middle of its band to 1 at the side. Bands sit `lift` m over the rock they are cut from.
 */
export function veinBands(
  rock: Mesh,
  cracks: FractureNetwork,
  rng: Rng,
  o: {
    readonly width: number;
    readonly lift: number;
    readonly tint: (p: Vec3, edge: number) => Vec3;
    /** Bands with a half-width over this, m, are cut down their middle, so that their colour can change
     * towards the edges; a thinner one takes its mean colour, and half the triangles. */
    readonly split: number;
    /** Pieces smaller than this are left out, m². */
    readonly scrap: number;
    /** Far: bands of one width, whole veins only, the largest first, in at most so many triangles. (With
     * every small piece left out instead, the gold was loose splinters.) */
    readonly most?: number;
    /** Which way the rock shows its face: of two seams alike, the far mesh keeps the one there. */
    readonly lens: Vec3;
    /** The rock's outward direction at a point, the same for every triangle that meets there. */
    readonly out: (p: Vec3) => Vec3;
  },
): Mesh {
  const swell = valueNoise(rng.fork('swell'), { scale: 1.1, octaves: 2 });
  const b = new MeshBuilder();
  const P = rock.positions;
  const N = rock.normals;
  const at = (m: Float32Array, v: number): Vec3 => [
    m[v * 3] ?? 0,
    m[v * 3 + 1] ?? 0,
    m[v * 3 + 2] ?? 0,
  ];
  const half = (p: Vec3): number =>
    o.width * (o.most ? 1 : Math.max(1e-3, Math.min(1, 0.6 + 1.1 * swell(p))));
  const whole: Piece[] = [];
  // Far, planes are metres wide and stand off the finer field: the way out is the mesh's own, one for all
  // the planes that meet at a corner, or a band would change its width in a step from each to the next.
  const way = o.most ? cornerNormals(rock) : o.out;
  for (let t = 0; t < rock.indices.length; t += 3) {
    const v = [rock.indices[t] ?? 0, rock.indices[t + 1] ?? 0, rock.indices[t + 2] ?? 0];
    const p = v.map((k) => at(P, k));
    const mid = [0, 1, 2].map((c) => p.reduce((s, q) => s + (q[c] ?? 0), 0) / 3);
    cracks.seek([mid[0] ?? 0, mid[1] ?? 0, mid[2] ?? 0]);
    if (cracks.gap > 1.2) continue;
    // Where three blocks meet, up to three veins share the triangle: each ends where the block it
    // does not belong to begins, so they join instead of stopping short of each other.
    const [i0, i1, i2] = [cracks.block, cracks.next, cracks.third];
    const veins = (
      [
        [i0, i1, i2],
        [i0, i2, i1],
        [i1, i2, i0],
      ] as const
    ).filter(([near, far]) => cracks.filled(near, far));
    if (veins.length === 0) continue;
    const corners = v.map((k, i): Corner => {
      const q = p[i] ?? [0, 0, 0];
      const n1 = way(q);
      const s = veins.flatMap(([near, far, other]) => {
        // Where the vein goes on into neither neighbouring crack it thins out over half a metre.
        const dead = !cracks.filled(near, other) && !cracks.filled(far, other);
        const end = cracks.side(q, near, other);
        // Where the skin runs along the crack instead of across it, the filling would crop out as a
        // broad patch: the band keeps its width on the skin.
        const lean = cracks.side([q[0] + n1[0], q[1] + n1[1], q[2] + n1[2]], near, far);
        const along = lean - cracks.side(q, near, far);
        const across = Math.max(0.2, Math.sqrt(Math.max(0, 1 - along * along)));
        const w = half(q) * across * (dead ? Math.max(0.04, Math.min(1, -end / 0.5)) : 1);
        return [cracks.side(q, near, far) / w, end / w];
      });
      // Lifted and lit one way at a corner, or the band would part along every edge.
      return { p: q, n: o.most ? n1 : at(N, k), s };
    });
    const drawn: number[] = [];
    veins.forEach(([near, far], own) => {
      const band = clip(clip(clip(corners, 2 * own, 1), 2 * own, -1), 2 * own + 1, 1);
      if (band.length < 3) return;
      const vein = [near, far].sort((a, c) => a - c).join();
      const piece: Piece = { vein, own, band, drawn };
      if (o.most) whole.push(piece);
      // Every corner of a whole band is on its edge: tinted there, the ore would be all stain.
      else if (Math.max(...p.map(half)) <= o.split) fan(b, piece, o, MEAN_EDGE);
      else fan(b, piece, o);
    });
  }
  for (const piece of largest(whole, o.most ?? 0, o.lens)) fan(b, piece, o, MEAN_EDGE);
  return ribbonUV(b.build(), ORE, trueBand(0.3), rng.fork('grain'));
}

/** The mean way out of `m` at each of its corner points, whichever faces meet there. */
function cornerNormals(m: Mesh): (p: Vec3) => Vec3 {
  const key = (p: Vec3): string => p.map((v) => Math.round(v * 1e4)).join();
  const sums = new Map<string, Vec3>();
  const read = (a: Float32Array, v: number): Vec3 => [a[v] ?? 0, a[v + 1] ?? 0, a[v + 2] ?? 0];
  for (let v = 0; v < m.positions.length; v += 3) {
    const [k, n] = [key(read(m.positions, v)), read(m.normals, v)];
    const s = sums.get(k) ?? [0, 0, 0];
    sums.set(k, [s[0] + n[0], s[1] + n[1], s[2] + n[2]]);
  }
  return (p) => {
    const s = sums.get(key(p)) ?? [0, 0, 1];
    const l = dmath.norm(s) || 1;
    return [s[0] / l, s[1] / l, s[2] / l];
  };
}

/** Where across a band its colour is the band's mean (0 the middle, 1 the edge). */
const MEAN_EDGE = 0.6;

interface Piece {
  /** The two blocks the vein runs between, and its place among those on this triangle. */
  readonly vein: string;
  readonly own: number;
  readonly band: readonly Corner[];
  /** The veins that this triangle has been given already. */
  readonly drawn: number[];
}

/** The pieces of a few veins, each vein whole, in at most `most` triangles: large ones, and each as far
 * from those already taken as its size allows, so that every side of the rock shows gold. */
function largest(pieces: readonly Piece[], most: number, lens: Vec3): Piece[] {
  const veins = new Map<string, { size: number; at: Vec3; tris: number; pieces: Piece[] }>();
  for (const p of pieces) {
    const v = veins.get(p.vein) ?? { size: 0, at: [0, 0, 0], tris: 0, pieces: [] };
    for (let k = 1; k + 1 < p.band.length; k++) v.size += area(p.band[0], p.band[k], p.band[k + 1]);
    v.at = p.band[0]?.p ?? v.at;
    v.tris += p.band.length - 2;
    v.pieces.push(p);
    veins.set(p.vein, v);
  }
  const rest = [...veins.values()];
  const taken: typeof rest = [];
  let left = most;
  for (;;) {
    const score = (v: (typeof rest)[number]): number =>
      v.tris > left || v.tris < SEAM || taken.includes(v)
        ? 0
        : v.size *
          Math.min(6, ...taken.map((t) => dmath.norm(sub(t.at, v.at)))) *
          (1.3 + (v.at[0] * lens[0] + v.at[1] * lens[1] + v.at[2] * lens[2]) / dmath.norm(v.at));
    const best = rest.reduce((a, b) => (score(b) > score(a) ? b : a), rest[0] ?? none);
    if (score(best) <= 0) return taken.flatMap((v) => v.pieces);
    taken.push(best);
    left -= best.tris;
  }
}
/** A far vein of fewer triangles is a splinter. */
const SEAM = 5;
const none = { size: 0, at: [0, 0, 0] as Vec3, tris: 0, pieces: [] as Piece[] };

function area(a?: Corner, b?: Corner, c?: Corner): number {
  if (!a || !b || !c) return 0;
  const n = cross(sub(b.p, a.p), sub(c.p, a.p));
  return dmath.norm(n) / 2;
}

/** A vein's band on one triangle, `lift` m over the rock, less what the veins drawn there before it
 * cover. With no `edge` it is cut down its middle and coloured by how near its side each corner is. */
function fan(
  b: MeshBuilder,
  { own, band, drawn }: Piece,
  o: {
    readonly lift: number;
    readonly scrap: number;
    readonly most?: number;
    readonly tint: (p: Vec3, edge: number) => Vec3;
  },
  edge?: number,
): void {
  let left: Corner[][] =
    edge === undefined ? [clip(band, 2 * own, 1, 0), clip(band, 2 * own, -1, 0)] : [[...band]];
  // Far, the gold is one flat colour and a seam has to stay whole: there a piece goes only when it is
  // covered all over.
  for (const v of drawn)
    left = left.flatMap((poly) => {
      const bare = outsideVein(poly, v);
      if (!o.most) return bare;
      return bare.some((q) => area(q[0], q[1], q[2]) > o.scrap) ? [poly] : [];
    });
  drawn.push(own);
  for (const poly of left) {
    const seen = poly
      .slice(2)
      .flatMap((_, k) => (area(poly[0], poly[k + 1], poly[k + 2]) < o.scrap ? [] : [k + 1]));
    if (seen.length === 0) continue;
    const ids = poly.map((c) =>
      b.vertex({
        p: [c.p[0] + c.n[0] * o.lift, c.p[1] + c.n[1] * o.lift, c.p[2] + c.n[2] * o.lift],
        n: c.n,
        uv: [0, 0],
        color: o.tint(c.p, edge ?? Math.abs(c.s[2 * own] ?? 0)),
      }),
    );
    for (const i of seen) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  }
}
