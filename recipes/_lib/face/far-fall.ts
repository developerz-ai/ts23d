// Long hair on the clothes at the far LOD: one sheet from the nape down the back, wider over the shoulders and
// ending in points. Near by the strand cards lie there (hair-strands.ts); the mass that is left without
// them stops inside the collar, and the elf's hair down to the shoulder blades was a stump at the switch.

import { type Mesh, MeshBuilder, normalize, type Vec3 } from '@developerz.ai/ts23d';
import { stripUv } from './quad.ts';

/** From the back of the skull past the nape, and half the sheet's width there: metres on a human head. */
const ROWS = [
  [0.115, 0.036],
  [0.07, 0.044],
  [0.025, 0.05],
  [-0.03, 0.068],
  [-0.085, 0.07],
] as const;
/** Its points: where across (−1 to 1), and how far down from the nape. */
const POINTS = [-0.112, -0.146, -0.122, -0.15, -0.108] as const;
const ACROSS = [-1, -0.5, 0, 0.5, 1] as const;
/** How far off the cloth it lies, metres; its top row is rooted that deep in the hair instead. */
export const OFF = 0.009;

/** The rearmost (least) X of `m` at (y, z); undefined where it has none. */
export function backAt(m: Mesh, y: number, z: number): number | undefined {
  let least: number | undefined;
  const at = (v: number): Vec3 => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(m.indices[t + k] ?? 0)) as [Vec3, Vec3, Vec3];
    const twice = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (Math.abs(twice) < 1e-12) continue;
    const u = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / twice;
    const v = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / twice;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v;
    if (least === undefined || x < least) least = x;
  }
  return least;
}

/** The sheet over `under` (clothes and what hair is left), `s` × a human head, in the far hair's tone. */
export function farFall(under: Mesh, nape: Vec3, s: number, color: Vec3): Mesh {
  const b = new MeshBuilder();
  const uvOf = stripUv('plain');
  const last = ROWS.at(-1)?.[1] ?? 0;
  const rows = [
    ...ROWS.map(([z, half]) => ACROSS.map((a) => [a * half, z] as const)),
    ACROSS.map((a, i) => [a * last * 0.9, POINTS[i] ?? 0] as const),
  ];
  let x = nape[0];
  const grid = rows.map((row, r) =>
    row.map(([y, z]) => {
      const p = [y * s, nape[2] + z * s] as const;
      x = (backAt(under, ...p) ?? x) + (r === 0 ? OFF : -OFF) * s;
      const [at, n]: [Vec3, Vec3] = [[x, ...p], normalize([-1, 4 * p[0], 0.15])];
      return b.vertex({ p: at, n, uv: uvOf(at, n), color });
    }),
  );
  for (let r = 0; r + 1 < grid.length; r++)
    for (let c = 0; c + 1 < ACROSS.length; c++) {
      const [p, q] = [grid[r] ?? [], grid[r + 1] ?? []];
      b.quad(p[c] ?? 0, p[c + 1] ?? 0, q[c + 1] ?? 0, q[c] ?? 0);
    }
  return b.build();
}
