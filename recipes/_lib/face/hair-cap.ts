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

/** `q` slid along the skin (normal `n`) onto the hairline. */
function onLine(q: Vec3, n: Vec3, hairline: Field): Vec3 {
  let at = q;
  for (let k = 0; k < 3; k++) {
    const h = hairline(at);
    const e = 5e-4;
    const g = [0, 1, 2].map((c) => {
      const to = (d: number): Vec3 => [
        at[0] + (c === 0 ? d : 0),
        at[1] + (c === 1 ? d : 0),
        at[2] + (c === 2 ? d : 0),
      ];
      return (hairline(to(e)) - hairline(to(-e))) / (2 * e);
    });
    const [gx = 0, gy = 0, gz = 0] = g;
    const up = gx * n[0] + gy * n[1] + gz * n[2];
    const t: Vec3 = [gx - up * n[0], gy - up * n[1], gz - up * n[2]];
    const l = t[0] * t[0] + t[1] * t[1] + t[2] * t[2];
    if (l < 1e-6) break;
    at = [at[0] - (t[0] * h) / l, at[1] - (t[1] * h) / l, at[2] - (t[2] * h) / l];
  }
  return at;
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
  for (const v of new Set(q)) {
    const [from, up, h] = [at(m.p, v), at(n, v), line[v] ?? 0];
    // (A quad across the line is cut on it, not kept or dropped whole: the head's own quads are
    // 12 mm wide, and the far hair's front edge was a row of teeth.)
    const to = h > 0 ? onLine(from, up, hairline) : from;
    const off = thick(to) - UNDER * s * Math.max(0, 1 + Math.min(0, h) / (0.004 * s));
    for (let c = 0; c < 3; c++)
      p[v * 3 + c] = (to[c] ?? 0) + (up[c] ?? 0) * (h > 0 ? -UNDER * s : off);
  }
  return compact(quadToMesh({ p, q }, () => color, stripUv('plain')));
}
