// The far rock's planes told apart by value. In flat light a mesh of one brown is a smooth lump, however
// it is cut: near by, blocks, scars and dust each have their own shade, and far off a plane stands for them.

import type { Mesh, Rng } from '@developerz.ai/ts23d';

/** Spread of the far planes' values about the rock's own. */
const PLANE_TONE = 0.5;

/** Each plane of `m`, whose corners its hard edges have split from its neighbours', in a tone of its own,
 * lighter the more it looks up. */
export function planeTones(m: Mesh, rng: Rng): Mesh {
  const plane = Int32Array.from({ length: m.positions.length / 3 }, (_, v) => v);
  const find = (v: number): number => {
    let r = v;
    while (plane[r] !== r) r = plane[r] ?? r;
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2]) plane[find(m.indices[t + k] ?? 0)] = find(m.indices[t] ?? 0);
  const tones = new Map<number, number>();
  const colors = m.colors.map((c, i) => {
    const v = Math.floor(i / 3);
    const id = find(v);
    const tone = tones.get(id) ?? 1 + PLANE_TONE * rng.range(-0.6, 0.6);
    tones.set(id, tone);
    return c * (tone + 0.4 * PLANE_TONE * (m.normals[v * 3 + 2] ?? 0));
  });
  return { ...m, colors };
}
