// The bigger crystals in the granite: pale feldspar up to three centimetres long and flakes of black mica, no two of
// one outline and none far off the stone's own tone, each lying on the stone as it is meshed and in the colour the
// stone has there. On the strip they were cut in two wherever one ribbon of it ends (ribbon-uv.ts): a ribbon is a
// hand wide.

import { dmath, type Mesh, MeshBuilder, type Rng, type Vec3 } from '@developerz.ai/ts23d';

/** Over the stone, m: less than a sheet that is seated may lie off its ground. */
const PROUD = 0.0008;

const plus = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const l = dmath.norm(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** About `count` crystals over the faces of `m`, as many to every square metre; none under the ground, on
 * moss or on soil. */
export function crystalsOn(m: Mesh, rng: Rng, count: number): Mesh {
  const read = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const faces = Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const ids = [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0);
    const [a, b, c] = ids.map((v) => read(m.positions, v)) as [Vec3, Vec3, Vec3];
    const n = cross(plus(b, a, -1), plus(c, a, -1));
    return { ids, a, b, c, n, size: dmath.norm(n) / 2 };
  });
  const whole = faces.reduce((s, f) => s + f.size, 0);
  const out = new MeshBuilder();
  // One every so many square metres, walked through face by face: an even spread, whatever the mesh.
  const each = whole / count;
  let due = each * rng.next();
  for (const { ids, a, b, c, n, size } of faces) {
    due -= size;
    while (due < 0) {
      due += each;
      let [u, v] = [rng.next(), rng.next()];
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const mica = rng.next() < 0.4;
      // Few big ones, many small: as in any broken stone.
      const small = rng.next();
      const wide = 0.0025 + (mica ? 0.002 : 0.004) * small * small;
      const long = wide * (mica ? rng.range(1, 1.4) : rng.range(1.2, 2.3));
      const turn = rng.range(0, 2 * Math.PI);
      const skew = rng.range(-0.35, 0.35);
      const up = unit(n);
      const p = plus(plus(plus(a, plus(b, a, -1), u), plus(c, a, -1), v), up, PROUD);
      const [ca, cb, cc] = ids.map((id) => read(m.colors, id)) as [Vec3, Vec3, Vec3];
      const base = plus(plus(plus(ca, plus(cb, ca, -1), u), plus(cc, ca, -1), v), up, 0);
      if (p[2] < 0.12 || base[1] > base[0] * 1.02) continue;
      const [dark, pale] = [rng.range(0.42, 0.8), rng.range(0.08, 0.32)];
      const tone = (x: number, k: number): number => (mica ? x * dark : x + (k - x) * pale);
      const color: Vec3 = [tone(base[0], 0.8), tone(base[1], 0.74), tone(base[2], 0.66)];
      const east = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up));
      const north = cross(up, east);
      const along = plus(plus([0, 0, 0], east, dmath.cos(turn)), north, dmath.sin(turn));
      const over = cross(up, along);
      /** A corner, further out or in than its neighbours: four alike were cut paper. */
      const corner = (x: number, y: number): number => {
        const k = rng.range(0.6, 1.15);
        return out.vertex({
          p: plus(plus(p, along, k * (x * long + skew * y * wide)), over, k * y * wide),
          n: up,
          uv: [0, 0],
          color,
        });
      };
      out.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1));
    }
  }
  return out.build();
}
