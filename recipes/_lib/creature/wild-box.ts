// The box a coat stays in: its cards may not grow the animal past its sourced width and height. Where
// the body itself is all but as wide as the box, at the shoulder and the haunch, every hair leans out
// of it by a few millimetres: those cards are pressed flat, as the coat lies there; a card over the top
// is a stray lock and goes, and so does one that lay past the side whole and was pressed into a line.

import { dmath, type Mesh, mappedOf } from '@developerz.ai/ts23d';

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
  const pressed = { ...cards, positions };
  const n = cards.indices.length / 3;
  const lost = new Set<number>();
  for (let t = 0; t < n; t++)
    if (areaOf(pressed, t) < 1e-10 && areaOf(cards, t) >= 1e-10) lost.add(t);
  const whole = lost.size === 0 ? pressed : only(pressed, (t) => !lost.has(t));
  return withinBox(whole, box.z === undefined ? {} : { z: box.z });
}

/** Area of triangle `t`, m². */
function areaOf(m: Mesh, t: number): number {
  const P = m.positions;
  const corner = (k: number): number => (m.indices[t * 3 + k] ?? 0) * 3;
  const [a, b, c] = [corner(0), corner(1), corner(2)];
  const d = (i: number, k: number): number => (P[i + k] ?? 0) - (P[a + k] ?? 0);
  const n = (i: number, k: number): number => d(b, i) * d(c, k) - d(b, k) * d(c, i);
  return dmath.hypot(n(1, 2), n(2, 0), n(0, 1)) / 2;
}

/** The triangles `keep` holds for, with the vertices they use, in the order they had. A skinned mesh
 *  keeps its joints and weights. */
function only(m: Mesh, keep: (t: number) => boolean): Mesh {
  const held: number[] = [];
  for (let t = 0; t < m.indices.length / 3; t++)
    if (keep(t)) for (let k = 0; k < 3; k++) held.push(m.indices[t * 3 + k] ?? 0);
  const used = [...new Set(held)].sort((a, b) => a - b);
  const remap = new Map(used.map((v, i) => [v, i]));
  const take = (src: Float32Array, k: number): Float32Array => {
    const out = new Float32Array(used.length * k);
    used.forEach((v, i) => {
      out.set(src.subarray(v * k, v * k + k), i * k);
    });
    return out;
  };
  const joints = new Uint16Array(m.joints ? used.length * 4 : 0);
  used.forEach((v, i) => {
    if (m.joints) joints.set(m.joints.subarray(v * 4, v * 4 + 4), i * 4);
  });
  return {
    positions: take(m.positions, 3),
    normals: take(m.normals, 3),
    uvs: take(m.uvs, 2),
    colors: take(m.colors, 3),
    indices: new Uint32Array(held.map((v) => remap.get(v) ?? 0)),
    ...(m.joints && m.weights ? { joints, weights: take(m.weights, 4) } : {}),
    ...mappedOf(m),
  };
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
  return only(cards, (t) => !dropped.has(ids[cards.indices[t * 3] ?? 0] ?? 0));
}
