// Stripes painted per vertex, following the form (README "Coat and stripe logic"):
//   trunk  dorso-ventral stripes anchored on the spine (shared by both sides so they meet over the
//          back), each side its own slant, wobble, reach, forks (Y), doubles and breaks — left and
//          right differ like a real tiger's. Denser toward the rear; on the haunch they bend back
//          round the thigh; sparse and broken on the shoulder; thinning into the white belly.
//   legs   leg-stripes.ts.
//   tail   dorsal dashes near the root, then full rings, thickening to a black tip.
// Deterministic: a fixed seed hashed per stripe, never Math.random. Returns coverage 0..1,
// antialiased with a band that widens at coarse LODs (vertex spacing).

import type { Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { arcT, smoothstep, spline } from '../_lib/creature/curve.ts';
import { SK } from './skeleton.ts';
import { lerpTable, TOP_LINE, whiteEdge } from './zones.ts';

const SEED = 1931;
/** Antialias half-band per LOD (metres). */
export const AA = [0.0065, 0.011, 0.022] as const;

/** Integer hash → [0, 1). */
export function hash(i: number, salt: number): number {
  let h = (i * 374761393 + salt * 668265263 + SEED * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

interface SideStripe {
  /** Shift along x per unit descent (+ = forward as it goes down). */
  readonly slant: number;
  /** Bend: extra slant growing with descent² (haunch stripes curve back). */
  readonly bend: number;
  readonly wobA: number;
  readonly wobF: number;
  readonly wobP: number;
  /** Where it ends, in descent units (1 = the white edge). */
  readonly reach: number;
  /** Where it starts (0 = on the spine; > 0 = begins on the flank). */
  readonly start: number;
  /** Half-width at the top, metres. */
  readonly w: number;
  /** Fork point (descent) or 2 = none. */
  readonly fork: number;
  /** A gap (descent) that breaks the stripe into a dash and a spot, or 2 = none. */
  readonly gap: number;
  /** A thin companion stripe this far behind, or 0. */
  readonly twin: number;
}

interface Stripe {
  readonly x: number;
  readonly side: readonly [SideStripe, SideStripe];
}

/** Stripe spacing along the back at x: denser to the rear (photos), wide on the shoulder. */
const spacing = (x: number): number =>
  lerpTable(
    [
      [-0.9, 0.056],
      [-0.5, 0.062],
      [0.0, 0.074],
      [0.3, 0.086],
      [0.55, 0.075],
      [0.8, 0.065],
    ],
    x,
  );

function sideOf(k: number, s: number, x: number): SideStripe {
  const r = (salt: number): number => hash(k * 2 + s, salt);
  const haunch = smoothstep(-0.35, -0.7, x);
  const shoulder = smoothstep(0.22, 0.38, x) * smoothstep(0.62, 0.5, x);
  return {
    slant: 0.05 + (r(1) - 0.5) * 0.08 - 0.04 * haunch,
    bend: -0.12 * haunch - (r(2) - 0.3) * 0.05,
    wobA: 0.004 + 0.01 * r(3),
    wobF: 5 + 6 * r(4),
    wobP: r(5) * 6.283,
    reach: (0.85 + 0.4 * r(6)) * (1 - 0.15 * shoulder),
    start: shoulder * (0.05 + 0.25 * r(7)) + (r(8) < 0.15 ? 0.2 + 0.3 * r(9) : 0),
    w: (0.008 + 0.014 * dmath.pow(r(10), 1.4)) * (1 - 0.25 * shoulder),
    fork: r(11) < 0.38 ? 0.35 + 0.35 * r(12) : 2,
    gap: r(13) < 0.3 ? 0.45 + 0.35 * r(14) : 2,
    twin: r(15) < 0.18 ? 0.018 + 0.008 * r(16) : 0,
  };
}

/** The stripe table, spine anchors from the tail root to the head (built once). */
const STRIPES: readonly Stripe[] = (() => {
  const out: Stripe[] = [];
  let x = -0.86;
  let k = 0;
  while (x < 0.76) {
    out.push({ x, side: [sideOf(k, 0, x), sideOf(k, 1, x)] });
    const sp = spacing(x);
    x += sp * (0.66 + 0.4 * hash(k, 99));
    k++;
  }
  return out;
})();

/** Coverage of a stripe of half-width w at distance d. */
export const cover = (d: number, w: number, aa: number): number =>
  w <= 0 ? 0 : smoothstep(w + aa, Math.max(0, w - aa), d);

/** Where a stripe's middle runs at descent `s`, before any fork. */
const centreAt = (a: number, st: SideStripe, s: number): number =>
  a + st.slant * s + st.bend * s * s + st.wobA * dmath.sin(st.wobF * s + st.wobP);

/** One side-stripe's coverage at (x, descent). */
function stripeAt(a: number, st: SideStripe, x: number, s: number, aa: number): number {
  if (s < st.start - 0.05 || s > st.reach + 0.05) return 0;
  const centre = centreAt(a, st, s);
  // Taper: full from the start, thinning over the last third of the reach; soft start.
  const taper =
    smoothstep(st.reach, st.reach - 0.3, s) * smoothstep(st.start - 0.05, st.start + 0.1, s);
  // Thinner toward the white belly.
  const w = st.w * taper * (1 - 0.35 * smoothstep(0.6, 1.1, s));
  let c: number;
  if (s > st.fork) {
    const spread = (s - st.fork) * 0.045;
    c = Math.max(
      cover(Math.abs(x - centre - spread), w * 0.7, aa),
      cover(Math.abs(x - centre + spread * 0.2), w * 0.6, aa),
    );
  } else c = cover(Math.abs(x - centre), w, aa);
  if (st.twin > 0 && s > 0.15 && s < st.reach * 0.75)
    c = Math.max(c, cover(Math.abs(x - centre + st.twin), w * 0.45, aa));
  if (st.gap < 2) c *= 1 - smoothstep(0.03, 0.0, Math.abs(s - st.gap) - 0.04);
  return c;
}

/** Index of the first stripe anchored at or after x. */
function lowerBound(x: number): number {
  let lo = 0;
  let hi = STRIPES.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if ((STRIPES[m]?.x ?? 0) < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** A point down a stripe: along the back, height, half-width (metres). */
export interface StripePoint {
  readonly x: number;
  readonly z: number;
  readonly w: number;
}

/** Half-width of a stripe too fine to be seen at LOD2, metres. */
const FINE = 0.0094;
/** And the least of the way down the flank that one runs: a shorter strip is a chip. */
const STUMP = 0.6;

/**
 * The far LOD's stripes: the near coat's, each on its own line, but for the finest and the shortest.
 * Points at the shares `down` of the way from beside the spine to the white edge, each with its width ÷
 * the near stripe's. far-stripes.ts lays them on the coat as strips: the far mesh's cells are four stripes
 * wide, and painted into them a stripe came out as a fat band or as random triangles. (Every second one at
 * 1.8 × its width, as it was, read as thick wedges.)
 */
export function farStripeLines(
  down: readonly (readonly [at: number, width: number])[],
): { side: 1 | -1; points: StripePoint[] }[] {
  return STRIPES.flatMap((q) =>
    ([1, -1] as const).flatMap((side) => {
      const st = q.side[side === 1 ? 0 : 1];
      const [from, to] = [Math.max(0.09, st.start), Math.min(1.05, st.reach)];
      if (st.w < FINE || to - from < STUMP) return [];
      const points = down.map(([t, wide]): StripePoint => {
        const s = from + (to - from) * t;
        const x = centreAt(q.x, st, s);
        const top = lerpTable(TOP_LINE, x);
        return { x, z: top - s * Math.max(0.05, top - whiteEdge(x)), w: st.w * wide };
      });
      return [{ side, points }];
    }),
  );
}

/** Trunk / neck stripes at a body point (0..1). */
export function bodyStripe(p: Vec3, lod: number): number {
  const [x, y, z] = p;
  // The far coat's stripes are strips laid on it (far-stripes.ts).
  if (lod === 2 || x < -0.95 || x > 0.8) return 0;
  const top = lerpTable(TOP_LINE, x);
  const edge = whiteEdge(x);
  const s = (top - z) / Math.max(0.05, top - edge);
  if (s < -0.1 || s > 1.3) return 0;
  // Legs below the trunk are leg stripes' business.
  if (z < 0.42) return 0;
  const side = y >= 0 ? 0 : 1;
  const aa = AA[lod as 0 | 1 | 2] ?? 0.02;
  const i = lowerBound(x);
  let c = 0;
  for (let j = i - 3; j <= i + 2; j++) {
    const st = STRIPES[j];
    if (!st) continue;
    c = Math.max(c, stripeAt(st.x, st.side[side], x, Math.max(0, s), aa));
  }
  return c;
}

/** Tail centre line (root → tip) with arc fractions, sampled once. */
const TAIL = spline(SK.tail, 8);
const TAIL_T = arcT(TAIL);

/** Arc fraction along the tail of the nearest centre-line point, and how far up p sits (−1..1). */
export function tailCoord(p: Vec3): { t: number; up: number } {
  let best = { t: 0, up: 0, d: Number.POSITIVE_INFINITY };
  for (let i = 0; i + 1 < TAIL.length; i++) {
    const a = TAIL[i];
    const b = TAIL[i + 1];
    if (!a || !b) continue;
    const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
    const u = Math.min(
      1,
      Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2),
    );
    const q: Vec3 = [a[0] + ab[0] * u, a[1] + ab[1] * u, a[2] + ab[2] * u];
    const d = dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (d < best.d) {
      const t0 = TAIL_T[i] ?? 0;
      const t1 = TAIL_T[i + 1] ?? 1;
      best = { t: t0 + (t1 - t0) * u, up: (p[2] - q[2]) / (d || 1), d };
    }
  }
  return { t: best.t, up: best.up };
}

/** Where the black end of the tail begins. */
export const TAIL_TIP = 0.9;

/** The tail's rings, root → tip: the middle of each and its half-width, as shares of its length. */
const RINGS = Array.from({ length: 11 }, (_, k) => ({
  t: 0.08 + (k / 10) * 0.78 + (hash(500 + k, 1) - 0.5) * 0.02,
  w: (0.008 + 0.014 * (k / 10)) * (0.85 + 0.3 * hash(500 + k, 2)),
}));

/** The rings a far tail can carry, a ring of triangles at either edge of each: every second one, as wide
 *  as it and half the one left out. */
export const farTailBands = (): { t: number; w: number }[] =>
  RINGS.filter((_, k) => k % 2 === 1).map(({ t, w }) => ({ t, w: w * 1.6 }));

/** Tail stripes (0..1): dorsal dashes near the root, then rings thickening to a black tip. */
export function tailStripe(p: Vec3, lod: number): number {
  const { t, up } = tailCoord(p);
  if (lod === 2) return t > TAIL_TIP || farTailBands().some((r) => Math.abs(t - r.t) < r.w) ? 1 : 0;
  const aa = (AA[lod as 0 | 1] ?? 0.02) / 0.99;
  if (t > TAIL_TIP) return smoothstep(TAIL_TIP, 0.93, t);
  let c = 0;
  RINGS.forEach((r, k) => {
    // The first rings only cross the top of the tail; later ones close all round.
    const mask = k < 4 ? smoothstep(-0.6 + k * 0.2, -0.1 + k * 0.2, up) : 1;
    c = Math.max(c, cover(Math.abs(t - r.t), r.w, aa) * mask);
  });
  return c;
}
