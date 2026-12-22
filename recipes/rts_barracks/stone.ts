// The stone the hall is built of: the pale core its split faces show, in the walls and in the rubble, and
// the blocks of a round wall.

import { dmath, type Mesh, MeshBuilder, type Rng, type Vec3 } from '@developerz.ai/ts23d';

/** Fresh sandstone inside a block: paler and warmer than its weathered skin. */
export const CORE: Vec3 = [0.85, 0.77, 0.6];

/** Value of a joint against its stone. */
export const JOINT = 0.42;

/**
 * A drum of ashlar (axis through `at`, radius `r`, turned in `segs` sides, coursed every 0.5 m with its bed
 * joints cut back into the profile): every block two sides wide, breaking joint over the course below, of
 * its own tone; the joints in shadow. Colour alone, on the lathe's own faces.
 */
export function ashlar(m: Mesh, at: Vec3, r: number, segs: number, rng: Rng): Mesh {
  const tones = new Map<string, number>();
  const b = new MeshBuilder();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const read = (a: Float32Array, v: number): Vec3 => [
      a[v * 3] ?? 0,
      a[v * 3 + 1] ?? 0,
      a[v * 3 + 2] ?? 0,
    ];
    const ps = ids.map((v) => read(m.positions, v));
    const out = ps.map((p) => dmath.hypot(p[0] - at[0], p[1] - at[1]));
    const [x, y] = [0, 1].map((k) => ps.reduce((s, p) => s + (p[k] ?? 0), 0) / 3) as [
      number,
      number,
    ];
    // Halfway up its band, which both triangles of a side share: their own middles lie a third apart,
    // on a tall band in two courses.
    const zs = ps.map((p) => p[2]);
    const z = (Math.min(...zs) + Math.max(...zs)) / 2;
    // Tops and the inside of an open drum are nobody's course.
    const face = Math.min(...out) > r - 0.04;
    const course = Math.floor((z - at[2]) / 0.5);
    // A lathe's first corner stands at −90°.
    const turn = dmath.atan2(y - at[1], x - at[0]) / (2 * Math.PI) + 1.25;
    const seg = Math.floor((turn % 1) * segs);
    const key = `${course},${Math.floor((seg + (course % 2)) / 2) % (segs / 2)}`;
    const own = tones.get(key) ?? rng.range(0.82, 1.06) * (rng.next() < 0.12 ? 0.84 : 1);
    tones.set(key, own);
    const [i = 0, j = 0, k = 0] = ids.map((v, n) => {
      const c = read(m.colors, v);
      const dark = (out[n] ?? r) < r - 0.015 ? JOINT : 1;
      const f = face ? own * dark : 1;
      return b.vertex({
        p: read(m.positions, v),
        n: read(m.normals, v),
        uv: [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0],
        color: [c[0] * f, c[1] * f, c[2] * f],
      });
    });
    b.tri(i, j, k);
  }
  return { ...m, ...b.build() };
}
