// Where on the animal each texel of a model body's map lies: the mesh's triangles rasterised in
// UV space at the map's own size. A mask is then a function of position in metres (asset frame),
// never of UV islands, so it crosses seams and reads the same on every LOD, which share the maps.
// The TypeScript twin of KIT in _lib/creature/texture-paint.ts, for work done after the import.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';

export interface Surface {
  /** Texels along the map's edge. */
  readonly size: number;
  /** Metres, 3 per texel; NaN off the islands. */
  readonly at: Float32Array;
  /** The triangle under each texel; -1 off the islands. */
  readonly tri: Int32Array;
  readonly mesh: Mesh;
}

/** Texels the islands grow by, so paint reaches under the bake's bleed. */
const MARGIN = 12;

export function surfaceOf(mesh: Mesh, size: number): Surface {
  const at = new Float32Array(size * size * 3).fill(Number.NaN);
  const tri = new Int32Array(size * size).fill(-1);
  const { positions: P, uvs, indices: T } = mesh;
  for (let t = 0; t < T.length; t += 3) {
    const v = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0];
    const [x0 = 0, x1 = 0, x2 = 0] = v.map((i) => (uvs[i * 2] ?? 0) * size - 0.5);
    const [y0 = 0, y1 = 0, y2 = 0] = v.map((i) => (uvs[i * 2 + 1] ?? 0) * size - 0.5);
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(d) < 1e-9) continue;
    const slack = 0.75 / (Math.sqrt(Math.abs(d)) + 1);
    const [xa, xb] = [Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1), Math.max(x0, x1, x2) + 1];
    const [ya, yb] = [Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1), Math.max(y0, y1, y2) + 1];
    for (let y = ya; y <= Math.min(yb, size - 1); y++)
      for (let x = xa; x <= Math.min(xb, size - 1); x++) {
        const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
        const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
        const c = 1 - a - b;
        if (a < -slack || b < -slack || c < -slack) continue;
        const o = y * size + x;
        tri[o] = t / 3;
        for (let k = 0; k < 3; k++)
          at[o * 3 + k] =
            a * (P[(v[0] ?? 0) * 3 + k] ?? 0) +
            b * (P[(v[1] ?? 0) * 3 + k] ?? 0) +
            c * (P[(v[2] ?? 0) * 3 + k] ?? 0);
      }
  }
  for (let pass = 0; pass < MARGIN; pass++) grow(at, tri, size);
  return { size, at, tri, mesh };
}

function grow(at: Float32Array, tri: Int32Array, size: number): void {
  const was = tri.slice();
  for (let o = 0; o < was.length; o++) {
    if (was[o] !== -1) continue;
    const x = o % size;
    const from = [x > 0 ? o - 1 : -1, x < size - 1 ? o + 1 : -1, o - size, o + size].find(
      (n) => (was[n] ?? -1) !== -1,
    );
    if (from === undefined) continue;
    tri[o] = was[from] ?? -1;
    at.copyWithin(o * 3, from * 3, from * 3 + 3);
  }
}

export const point = (s: Surface, o: number): Vec3 => [
  s.at[o * 3] ?? 0,
  s.at[o * 3 + 1] ?? 0,
  s.at[o * 3 + 2] ?? 0,
];

/** The map's axes on the animal at one texel: unit vectors along the image's right and up. */
export function frameOf(s: Surface, o: number): readonly [Vec3, Vec3] {
  const { positions: P, uvs, indices: T } = s.mesh;
  const t = (s.tri[o] ?? 0) * 3;
  const [a, b, c] = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0];
  const du = (i: number, k: number) => (uvs[i * 2 + k] ?? 0) - (uvs[a * 2 + k] ?? 0);
  const [u1, v1, u2, v2] = [du(b, 0), du(b, 1), du(c, 0), du(c, 1)];
  const flip = u1 * v2 - u2 * v1 < 0 ? -1 : 1;
  const edge = (i: number, k: number) => (P[i * 3 + k] ?? 0) - (P[a * 3 + k] ?? 0);
  const axis = (p: number, q: number): Vec3 =>
    unit([0, 1, 2].map((k) => flip * (p * edge(b, k) + q * edge(c, k))));
  return [axis(v2, -v1), axis(u2, -u1)];
}

const unit = (v: readonly number[]): Vec3 => {
  const [x = 0, y = 0, z = 0] = v;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};
