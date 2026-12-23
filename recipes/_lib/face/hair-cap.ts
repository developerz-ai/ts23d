// The hair's mass on the scalp, cut from the head's own quads: each vertex inside the hairline
// moves out along its normal to the mass's surface (hair.ts `hairMass`), and along the hairline it
// dips just under the skin, so the hair starts at a clean line and rises from nothing. A voxel mesh
// of the same field has 7 mm cells: it ended in a wall a centimetre high across the forehead, and
// the cards rooted on that wall stood up as square tiles.

import type { Field, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { compact } from './compact.ts';
import type { FaceHead } from './head.ts';
import { quadNormals, quadToMesh, stripUv, subdivide } from './quad.ts';

/** How far under the skin the cap's edge lies, and how far inside the hairline a quad must reach to
 *  be hair at all (metres). */
const UNDER = 0.0012;
const REACH = 0.002;

/** Where the hairline crosses the scalp between `a`, in the hair, and `b`, outside it. */
function crossing(a: Vec3, b: Vec3, hairline: Field): Vec3 {
  const on = (t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  let [lo, hi] = [0, 1];
  for (let k = 0; k < 10; k++) {
    const t = (lo + hi) / 2;
    if (hairline(on(t)) < 0) lo = t;
    else hi = t;
  }
  return on((lo + hi) / 2);
}

/** For each corner of the quads `q` that lies outside the line, the corners in the hair it is tied
 *  to: along the quads' sides, or across a quad where no side leads there. */
function inward(q: ArrayLike<number>, line: ArrayLike<number>): Map<number, number[]> {
  const sides = new Map<number, Set<number>>();
  const across = new Map<number, Set<number>>();
  for (let i = 0; i < q.length; i++) {
    const v = q[i] ?? 0;
    if ((line[v] ?? 0) <= 0) continue;
    for (const d of [1, 2, 3]) {
      const w = q[i - (i % 4) + ((i + d) % 4)] ?? 0;
      if ((line[w] ?? 0) >= 0) continue;
      const to = d === 2 ? across : sides;
      to.set(v, (to.get(v) ?? new Set()).add(w));
    }
  }
  return new Map([...across, ...sides].map(([v, to]) => [v, [...to]]));
}

export function hairCap(
  head: FaceHead,
  /** How thick the hair stands on the scalp at a point. */
  thick: Field,
  hairline: Field,
  color: Vec3,
  levels: number,
): Mesh {
  let m = head.mesh;
  for (let i = 0; i < levels; i++) m = subdivide(m);
  const s = head.scale;
  const n = quadNormals(m);
  const at = (a: ArrayLike<number>, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const line = Float64Array.from({ length: m.p.length / 3 }, (_, v) => hairline(at(m.p, v)));
  const grown = (f: number): boolean =>
    Math.min(...[0, 1, 2, 3].map((k) => line[m.q[f + k] ?? 0] ?? 1)) < -REACH * s;
  const q = m.q.filter((_, i) => grown(i - (i % 4)));
  const p = Float64Array.from(m.p);
  const ties = inward(q, line);
  for (const v of new Set(q)) {
    const [from, up, h] = [at(m.p, v), at(n, v), line[v] ?? 0];
    // (A quad across the line is cut on it, not kept or dropped whole: the head's own quads are
    // 12 mm wide, and the far hair's front edge was a row of teeth. Its corner goes to the middle of
    // the places where the line crosses the quads round it, so the rim stays on the scalp: slid
    // toward the line by its slope, it left a curved head by up to 5 mm.)
    const cuts = (ties.get(v) ?? []).map((w) => crossing(at(m.p, w), from, hairline));
    const mean = (c: 0 | 1 | 2): number => cuts.reduce((sum, x) => sum + x[c], 0) / cuts.length;
    const to: Vec3 = cuts.length > 0 ? [mean(0), mean(1), mean(2)] : from;
    const off = thick(to) - UNDER * s * Math.max(0, 1 + Math.min(0, h) / (0.004 * s));
    for (let c = 0; c < 3; c++)
      p[v * 3 + c] = (to[c] ?? 0) + (up[c] ?? 0) * (h > 0 ? -UNDER * s : off);
  }
  return compact(quadToMesh({ p, q }, () => color, stripUv('plain')));
}
