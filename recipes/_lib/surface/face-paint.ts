// Hard-edged colour on a mesh that is there, for no triangle: far away a mark is a block of colour in
// the right place, but colours on shared corners only blend into each other, and the mark is gone. A
// painted face stands on corners of its own instead, in the same place under the same normal, so the
// form shades as before. Paint a skinned mesh after it is bound: split first, its faces are loose pieces.

import { type Mesh, SKIN_INFLUENCES, type Vec3 } from '@developerz.ai/ts23d';

/** `m` with each triangle in the one colour `paint` gives it, by its number and its three corners'
 *  vertex numbers; undefined leaves it as it is. Neighbours in one colour go on sharing corners. */
export function facePainted(
  m: Mesh,
  paint: (triangle: number, corners: readonly [number, number, number]) => Vec3 | undefined,
): Mesh {
  const from: number[] = [];
  const colors: number[] = [];
  const indices = new Uint32Array(m.indices.length);
  const made = new Map<string, number>();
  for (let i = 0; i < m.indices.length; i += 3) {
    const corners = [m.indices[i] ?? 0, m.indices[i + 1] ?? 0, m.indices[i + 2] ?? 0] as const;
    const flat = paint(i / 3, corners);
    corners.forEach((v, k) => {
      const key = flat ? `${v}:${flat.join()}` : `${v}`;
      const id = made.get(key) ?? from.length;
      if (id === from.length) {
        made.set(key, id);
        from.push(v);
        colors.push(...(flat ?? [0, 1, 2].map((c) => m.colors[v * 3 + c] ?? 0)));
      }
      indices[i + k] = id;
    });
  }
  const pick = (a: ArrayLike<number>, size: number): number[] =>
    from.flatMap((v) => Array.from({ length: size }, (_, k) => a[v * size + k] ?? 0));
  return {
    ...m,
    positions: new Float32Array(pick(m.positions, 3)),
    normals: new Float32Array(pick(m.normals, 3)),
    uvs: new Float32Array(pick(m.uvs, 2)),
    colors: new Float32Array(colors),
    indices,
    ...(m.joints ? { joints: new Uint16Array(pick(m.joints, SKIN_INFLUENCES)) } : {}),
    ...(m.weights ? { weights: new Float32Array(pick(m.weights, SKIN_INFLUENCES)) } : {}),
    ...(m.morphs
      ? {
          morphs: m.morphs.map((d) => ({
            ...d,
            positions: new Float32Array(pick(d.positions, 3)),
          })),
        }
      : {}),
  };
}
