// A mesh without the vertices none of its triangles use: a part cut from a larger one (the skin an
// outfit leaves bare, the hair's cap) would otherwise ship, and be measured by, the rest of it.

import type { Mesh } from '@developerz.ai/ts23d';

/** `m` with only the triangles in `indices` (default: its own) and the vertices they use. */
export function compact(m: Mesh, indices: ArrayLike<number> = m.indices): Mesh {
  const to = new Int32Array(m.positions.length / 3).fill(-1);
  const from: number[] = [];
  const kept = Uint32Array.from({ length: indices.length }, (_, i) => {
    const v = indices[i] ?? 0;
    if ((to[v] ?? -1) < 0) to[v] = from.push(v) - 1;
    return to[v] ?? 0;
  });
  const fill = <A extends Float32Array | Uint16Array>(out: A, a: A, width: number): A => {
    for (let i = 0; i < out.length; i++)
      out[i] = a[(from[Math.floor(i / width)] ?? 0) * width + (i % width)] ?? 0;
    return out;
  };
  const pick = (a: Float32Array, width: number): Float32Array =>
    fill(new Float32Array(from.length * width), a, width);
  return {
    ...m,
    positions: pick(m.positions, 3),
    normals: pick(m.normals, 3),
    uvs: pick(m.uvs, 2),
    colors: pick(m.colors, 3),
    ...(m.joints ? { joints: fill(new Uint16Array(from.length * 4), m.joints, 4) } : {}),
    ...(m.weights ? { weights: pick(m.weights, 4) } : {}),
    ...(m.morphs
      ? { morphs: m.morphs.map((d) => ({ ...d, positions: pick(d.positions, 3) })) }
      : {}),
    indices: kept,
  };
}
