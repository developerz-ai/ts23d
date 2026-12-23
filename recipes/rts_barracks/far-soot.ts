// Soot on walls that have corners at their ends only. `soot` darkens a mesh corner by corner; near, a wall
// has one every few decimetres, but far off a bay is one quad, and the smoke in the middle of it fell between
// its corners: the hall was clean at LOD2. Here every flat face takes the mean of the soot that lies on it.

import { type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';

/** Points looked at along each side of a triangle. */
const LOOK = 6;

type Dirty = (m: Mesh) => Mesh;
const at = (a: ArrayLike<number>, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];

/** Runs of triangles that make one flat face: neighbours in the list that share a side and a normal. */
function faces(m: Mesh): number[][] {
  const key = (v: number): string => at(m.positions, v).join();
  const out: number[][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const last = out.at(-1);
    const corners = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const before = last?.flatMap((s) => [0, 1, 2].map((k) => m.indices[s + k] ?? 0)) ?? [];
    const known = new Set(before.map(key));
    const [a, b] = [at(m.normals, corners[0] ?? 0), at(m.normals, before[0] ?? 0)];
    const flat = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.999;
    if (last && flat && corners.filter((v) => known.has(key(v))).length >= 2) last.push(t);
    else out.push([t]);
  }
  return out;
}

/** The middle of each small triangle of a net laid over triangle `t`, all of `color`. */
function net(m: Mesh, ts: readonly number[], color: number): Mesh {
  const [positions, normals]: [number[], number[]] = [[], []];
  for (const t of ts) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = ids.map((v) => at(m.positions, v));
    if (!a || !b || !c) continue;
    const [u, w] = [sub(b, a), sub(c, a)];
    for (let i = 0; i < LOOK; i++)
      for (let j = 0; i + j < LOOK; j++) {
        const [x, y] = [(i + 1 / 3) / LOOK, (j + 1 / 3) / LOOK];
        positions.push(...[0, 1, 2].map((k) => (a[k] ?? 0) + (u[k] ?? 0) * x + (w[k] ?? 0) * y));
        normals.push(...at(m.normals, ids[0] ?? 0));
      }
  }
  const n = positions.length / 3;
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    uvs: new Float32Array(n * 2),
    colors: new Float32Array(n * 3).fill(color),
    indices: Uint32Array.from({ length: n - (n % 3) }, (_, i) => i),
  };
}

const mean = (a: Float32Array): Vec3 => {
  const n = a.length / 3 || 1;
  const sum = [0, 0, 0];
  a.forEach((v, i) => {
    sum[i % 3] = (sum[i % 3] ?? 0) + v / n;
  });
  return [sum[0] ?? 0, sum[1] ?? 0, sum[2] ?? 0];
};

/** `m` with each of its flat faces as dark, on the whole, as `dirty` would make a finely cut one. */
export function meanSoot(m: Mesh, dirty: Dirty): Mesh {
  const from: number[] = [];
  const colors: number[] = [];
  const indices = new Uint32Array(m.indices.length);
  for (const ts of faces(m)) {
    // What becomes of black and of white there tells what becomes of every colour between.
    const [low, high] = [mean(dirty(net(m, ts, 0)).colors), mean(dirty(net(m, ts, 1)).colors)];
    const made = new Map<number, number>();
    for (const t of ts)
      for (let k = 0; k < 3; k++) {
        const v = m.indices[t + k] ?? 0;
        const id = made.get(v) ?? from.length;
        if (id === from.length) {
          made.set(v, id);
          from.push(v);
          const c = at(m.colors, v);
          colors.push(
            ...[0, 1, 2].map((q) => (low[q] ?? 0) + (c[q] ?? 0) * ((high[q] ?? 0) - (low[q] ?? 0))),
          );
        }
        indices[t + k] = id;
      }
  }
  return {
    ...m,
    positions: Float32Array.from(from.flatMap((v) => [...at(m.positions, v)])),
    normals: Float32Array.from(from.flatMap((v) => [...at(m.normals, v)])),
    uvs: Float32Array.from(from.flatMap((v) => [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0])),
    colors: Float32Array.from(colors),
    indices,
  };
}
