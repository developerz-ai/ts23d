// The box a coat stays in: its cards may not grow the animal past its sourced width and height. Where
// the body itself is all but as wide as the box, at the shoulder and the haunch, every hair leans out
// of it by a few millimetres: those cards are pressed flat, as the coat lies there; a card over the top
// is a stray lock and goes.

import type { Mesh } from '@developerz.ai/ts23d';

/** Half-width and height, metres, in the asset frame. */
export interface CoatBox {
  readonly y?: number;
  readonly z?: number;
}

/** The cards inside the box: pressed onto its sides, dropped where they pass its top. */
export function boxed(cards: Mesh, box: CoatBox): Mesh {
  if (box.y === undefined) return withinBox(cards, box);
  // (A hundredth of a millimetre inside: rounded to 32 bits, the box itself can lie outside it.)
  const y = box.y - 1e-5;
  const positions = new Float32Array(cards.positions);
  for (let i = 1; i < positions.length; i += 3)
    positions[i] = Math.max(-y, Math.min(y, positions[i] ?? 0));
  return withinBox({ ...cards, positions }, box.z === undefined ? {} : { z: box.z });
}

/** Each vertex's connected piece (the lowest vertex index in it). */
function pieces(m: Mesh): Int32Array {
  const parent = new Int32Array(m.positions.length / 3).map((_, i) => i);
  const find = (v: number): number => {
    let r = v;
    while ((parent[r] ?? r) !== r) r = parent[r] ?? r;
    while ((parent[v] ?? v) !== r) {
      const next = parent[v] ?? r;
      parent[v] = r;
      v = next;
    }
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    for (const k of [1, 2]) {
      // Re-find the first corner's root each time: the previous union may have moved it.
      const a = find(m.indices[t] ?? 0);
      const b = find(m.indices[t + k] ?? 0);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  }
  return parent.map((_, v) => find(v));
}

/**
 * Drop every card (connected piece) with a vertex outside the box |y| ≤ `y`, z ≤ `z`: the coat
 * may not grow the animal past its sourced width and height, whatever a stray lock does.
 * A skinned mesh keeps its joints and weights.
 */
export function withinBox(cards: Mesh, box: CoatBox): Mesh {
  const ids = pieces(cards);
  const n = ids.length;
  const dropped = new Set<number>();
  const P = cards.positions;
  for (let v = 0; v < n; v++)
    if (
      Math.abs(P[v * 3 + 1] ?? 0) > (box.y ?? Infinity) ||
      (P[v * 3 + 2] ?? 0) > (box.z ?? Infinity)
    )
      dropped.add(ids[v] ?? v);
  if (dropped.size === 0) return cards;
  const remap = new Int32Array(n).fill(-1);
  const keep: number[] = [];
  for (let v = 0; v < n; v++)
    if (!dropped.has(ids[v] ?? v)) {
      remap[v] = keep.length;
      keep.push(v);
    }
  const take = (src: Float32Array, k: number): Float32Array => {
    const out = new Float32Array(keep.length * k);
    keep.forEach((v, i) => {
      for (let c = 0; c < k; c++) out[i * k + c] = src[v * k + c] ?? 0;
    });
    return out;
  };
  const indices: number[] = [];
  for (let t = 0; t < cards.indices.length; t += 3) {
    const a = remap[cards.indices[t] ?? 0] ?? -1;
    if (a < 0) continue;
    indices.push(a, remap[cards.indices[t + 1] ?? 0] ?? 0, remap[cards.indices[t + 2] ?? 0] ?? 0);
  }
  const joints = new Uint16Array(cards.joints ? keep.length * 4 : 0);
  if (cards.joints)
    keep.forEach((v, i) => {
      for (let c = 0; c < 4; c++) joints[i * 4 + c] = cards.joints?.[v * 4 + c] ?? 0;
    });
  return {
    positions: take(cards.positions, 3),
    normals: take(cards.normals, 3),
    uvs: take(cards.uvs, 2),
    colors: take(cards.colors, 3),
    indices: new Uint32Array(indices),
    ...(cards.joints && cards.weights ? { joints, weights: take(cards.weights, 4) } : {}),
  };
}
