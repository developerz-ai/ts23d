// Planks: a section swept along the grain, mapped at true scale. Every edge of the section names the
// board its texture comes from and is cut where the sheet row ends, so no triangle ever stretches
// one row over more wood than it was painted for. Ends get their own end-grain face and a worn rim.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type StripId,
  stripRect,
  sub,
  type Vec2,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { rowUv as at, type Board } from '../_lib/surface/sheet-map.ts';
import { END, OAK } from './materials.ts';

/** Which board a face shows, and where on it the face starts. */
export interface Skin {
  readonly board: Board;
  /** Metres along / across the grain at the start of the plank / of the edge. */
  readonly u?: number;
  readonly v?: number;
  /** The board lies across the plank: its grain runs round the section (grooves at the ends). */
  readonly cross?: boolean;
  /** A picture: every row at its own height at every LOD, never one row over the whole face. */
  readonly picture?: boolean;
}

/** A corner of the section; `skin` dresses the edge from here to the next corner. */
export interface Corner {
  readonly p: Vec2;
  readonly skin?: Skin;
  /** Overrides `skin` for the stretch of grain [from, to]; `null` leaves the face open there. */
  readonly inlays?: readonly {
    readonly from: number;
    readonly to: number;
    readonly skin: Skin | null;
  }[];
}

export interface PlankOptions {
  /** Convex outline in the section plane, any winding. */
  readonly section: readonly Corner[];
  /** Cuts along the grain, ascending; the first and last are the ends. */
  readonly stations: readonly number[];
  /** Section point + distance along the grain → asset space. */
  readonly lift: (p: Vec2, g: number) => Vec3;
  /** Where on the oak board this plank was cut, so no two show the same grain. */
  readonly cut: Vec2;
  /** Width of the worn rim round each end, metres. */
  readonly rim: number;
  readonly tint: (p: Vec3) => Vec3;
  /** Moves a point: chips and rubbed corners. */
  readonly wear?: (p: Vec3) => Vec3;
  /** 1 near · 2 each row covers twice its height · 0 one row over a whole face. Fewer cuts far away. */
  readonly rows?: 0 | 1 | 2;
}

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

/** Cuts of [0, len] where a row of `board` ends, given the face starts `v` metres into it. */
function rowCuts(len: number, v: number, band: number): number[] {
  const out = [0];
  for (let k = Math.floor(v / band) + 1; k * band - v < len - 1e-6; k++)
    if (k * band - v > 1e-6) out.push(k * band - v);
  out.push(len);
  return out;
}

/** `cuts` with the ends of the edge's inlays among them; an end within a hair of a cut is that cut. */
function spans(cuts: readonly number[], inlays: Corner['inlays'] = []): readonly number[] {
  const [lo, hi] = [cuts[0] ?? 0, cuts.at(-1) ?? 1];
  const own = inlays
    .flatMap((x) => [x.from, x.to])
    .filter((g) => g > lo && g < hi && cuts.every((c) => Math.abs(c - g) > 0.0008));
  return own.length === 0 ? cuts : [...new Set([...cuts, ...own])].sort((a, b) => a - b);
}

export function plank(o: PlankOptions): Mesh {
  const b = new MeshBuilder();
  const used = new Set<StripId>();
  const n = o.section.length;
  const centre = o.section.reduce<Vec2>((s, c) => [s[0] + c.p[0] / n, s[1] + c.p[1] / n], [0, 0]);
  const [g0, g1] = [o.stations[0] ?? 0, o.stations.at(-1) ?? 1];
  // The rim: the end rings shrink towards the middle of the section by the rim's width. It is one
  // straight bevel, so a station inside it cuts nothing.
  const clear = (g: number): boolean => g > g0 + o.rim + 1e-6 && g < g1 - o.rim - 1e-6;
  const rings =
    o.rim > 0 ? [g0, g0 + o.rim, ...o.stations.filter(clear), g1 - o.rim, g1] : o.stations;
  const ring = (p: Vec2, g: number): Vec2 => {
    if (o.rim === 0 || (g > g0 + 1e-9 && g < g1 - 1e-9)) return p;
    const step = (k: 0 | 1): number => {
      const d = p[k] - centre[k];
      return p[k] - Math.sign(d) * Math.min(o.rim, Math.abs(d) * 0.9);
    };
    return [step(0), step(1)];
  };
  const point = (p: Vec2, g: number): Vec3 => {
    const q = o.lift(ring(p, g), g);
    return o.wear ? o.wear(q) : q;
  };
  /** Section winding and lift may mirror: one sign for the whole plank. */
  const flip = ((): boolean => {
    const [a, c] = [o.section[0]?.p ?? centre, o.section[1]?.p ?? centre];
    const [p, q, r] = [o.lift(a, g0), o.lift(c, g0), o.lift(a, g1)];
    const [e, f] = [sub(q, p), sub(r, p)];
    const out = sub(p, o.lift(centre, g0));
    const nrm = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    return (nrm[0] ?? 0) * out[0] + (nrm[1] ?? 0) * out[1] + (nrm[2] ?? 0) * out[2] < 0;
  })();
  const quad = (c: readonly { p: Vec3; uv: Vec2 }[]): void => {
    const ids = c.map((v) => b.vertex({ p: v.p, n: [0, 0, 1], uv: v.uv, color: o.tint(v.p) }));
    const [i = 0, j = 0, k = 0, l = 0] = flip ? [...ids].reverse() : ids;
    b.quad(i, j, k, l);
  };
  let run = o.cut[1];
  o.section.forEach((c, i) => {
    const next = o.section[(i + 1) % n] ?? c;
    const len = dmath.hypot(next.p[0] - c.p[0], next.p[1] - c.p[1]);
    // A corner rounded by 0 (the far LOD) repeats its point.
    if (len < 1e-7) return;
    const face: Skin = c.skin ?? { board: OAK, u: o.cut[0], v: run };
    run += len;
    const cuts = spans(rings, c.inlays);
    for (let s = 0; s + 1 < cuts.length; s++) {
      const [ga, gb] = [cuts[s] ?? 0, cuts[s + 1] ?? 0];
      const mid = (ga + gb) / 2;
      const inlay = c.inlays?.find((x) => mid > x.from && mid < x.to);
      if (inlay?.skin === null) continue;
      const skin = inlay?.skin ?? face;
      const { board } = skin;
      const v = skin.v ?? 0;
      const band = board.band * (skin.picture ? 1 : (o.rows ?? 1));
      const whole = band === 0 || board.rows.length === 1;
      const steps = whole || skin.cross ? [0, len] : rowCuts(len, v, band);
      for (let k = 0; k + 1 < steps.length; k++) {
        const [va, vb] = [steps[k] ?? 0, steps[k + 1] ?? 0];
        const course = whole ? 0 : Math.floor((v + (va + vb) / 2) / band);
        const strip = board.rows[course % board.rows.length] ?? 'plain';
        // Past the last row the board starts over somewhere else along its length: no repeat shows.
        const shift = Math.floor(course / board.rows.length) * 1.27;
        used.add(strip);
        const r = stripRect(strip);
        const origin = inlay ? inlay.from : g0;
        const uv = (d: number, g: number): Vec2 => {
          if (skin.cross) return at(r, (skin.u ?? 0) + d, (g - origin) / board.band);
          const u = (skin.u ?? 0) + shift + g - origin;
          return at(
            r,
            u,
            whole ? d / (band === 0 ? len : Math.max(len, band)) : (v + d) / band - course,
          );
        };
        const [pa, pb] = [lerp(c.p, next.p, va / len), lerp(c.p, next.p, vb / len)];
        quad([
          { p: point(pa, ga), uv: uv(va, ga) },
          { p: point(pb, ga), uv: uv(vb, ga) },
          { p: point(pb, gb), uv: uv(vb, gb) },
          { p: point(pa, gb), uv: uv(va, gb) },
        ]);
      }
    }
  });
  ends(b, o, point, flip, [g0, g1]);
  for (const r of END.rows) used.add(r);
  return weightedNormals(mappedOnto(b.build(), ...used), { hardAngle: 50 });
}

/** Both end-grain faces, the long side of the section along the rings. */
function ends(
  b: MeshBuilder,
  o: PlankOptions,
  point: (p: Vec2, g: number) => Vec3,
  flip: boolean,
  at2: Vec2,
): void {
  const pts = o.section
    .map((c) => c.p)
    .filter((p, i, all) => {
      const q = all[(i + 1) % all.length] ?? p;
      return dmath.hypot(q[0] - p[0], q[1] - p[1]) > 1e-7;
    });
  const lo: Vec2 = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))];
  const hi: Vec2 = [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const tall = hi[1] - lo[1] > hi[0] - lo[0];
  const r = stripRect(END.rows[0] ?? 'plain');
  at2.forEach((g, end) => {
    const ids = pts.map((p) => {
      const d: Vec2 = tall ? [p[1] - lo[1], p[0] - lo[0]] : [p[0] - lo[0], p[1] - lo[1]];
      const q = point(p, g);
      return b.vertex({
        p: q,
        n: [0, 0, 1],
        uv: at(r, d[0] + o.cut[0] + end * 0.37, (d[1] + 0.004) / END.band),
        color: o.tint(q),
      });
    });
    for (let i = 1; i + 1 < ids.length; i++) {
      const [x = 0, y = 0, z = 0] = [ids[0], ids[i], ids[i + 1]];
      if (flip === (end === 0)) b.tri(x, y, z);
      else b.tri(x, z, y);
    }
  });
}

/** A rectangle [lo, hi] with its corners taken off by `r`; edges in order bottom, right, top, left. */
export function rounded(lo: Vec2, hi: Vec2, r: number, skins: readonly Corner[] = []): Corner[] {
  const c = (x: number, y: number, k?: number): Corner => {
    const s = k === undefined ? undefined : skins[k];
    return s ? { ...s, p: [x, y] } : { p: [x, y] };
  };
  if (r === 0)
    return [c(lo[0], lo[1], 0), c(hi[0], lo[1], 1), c(hi[0], hi[1], 2), c(lo[0], hi[1], 3)];
  return [
    c(lo[0] + r, lo[1], 0),
    c(hi[0] - r, lo[1]),
    c(hi[0], lo[1] + r, 1),
    c(hi[0], hi[1] - r),
    c(hi[0] - r, hi[1], 2),
    c(lo[0] + r, hi[1]),
    c(lo[0], hi[1] - r, 3),
    c(lo[0], lo[1] + r),
  ];
}

/** Cuts of a long edge into reeding, plain oak, reeding: corners to splice into a section. */
export function reeded(a: Vec2, b: Vec2, reed: Board, oak: Skin): Corner[] {
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  const t = reed.band / len;
  return [
    { p: a, skin: { board: reed, u: oak.u ?? 0 } },
    { p: lerp(a, b, t), skin: oak },
    { p: lerp(a, b, 1 - t), skin: { board: reed, u: (oak.u ?? 0) + 0.7 } },
  ];
}
