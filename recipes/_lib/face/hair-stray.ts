// Strand cards that ended up where no hair may lie are not grown. Long hair is steered (combed back,
// kept out of the head and the shoulders), but a card is a few straight steps: now and then one
// from the nape passes through the neck and comes out over the throat. One such lock across bare
// skin is what the eye goes to, so the finished cards are looked at, every vertex of them.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import type { FaceHead } from './head.ts';
import { LEFT } from './landmarks.ts';

/** Whether a card rooted at `root` may not have a vertex at `p`. */
export type Stray = (p: Vec3, root: Vec3) => boolean;

/** The cheeks, jaw and throat: ahead of the ears, from the lobes down. */
export function belowTheFace(head: FaceHead): (p: Vec3) => boolean {
  const lobe = head.map(LEFT.earLobe);
  return (p) => p[0] > lobe[0] && p[2] < lobe[2];
}

/** 1 on every vertex that belongs to the card of the vertex before it: a card's vertices follow
 *  one another, and its triangles tie them together. */
function tiedOf(cards: Mesh): Uint8Array {
  const { positions: P, indices: T } = cards;
  const tied = new Uint8Array(P.length / 3);
  for (let t = 0; t < T.length; t += 3) {
    const [a = 0, b = 0, c = 0] = [T[t], T[t + 1], T[t + 2]];
    tied.fill(1, Math.min(a, b, c) + 1, Math.max(a, b, c) + 1);
  }
  return tied;
}

/** Shares of its width a card keeps at its root row and the next. */
const ROOT = [0.3, 0.75] as const;

/** `cards` with each root end drawn in to a point: hair springs from a few follicles. A card is as
 *  wide at its root as anywhere, and where no card in front covers it, that end is a square tile. */
export function pointedRoots(cards: Mesh): Mesh {
  const tied = tiedOf(cards);
  const P = Float32Array.from(cards.positions);
  const V = P.length / 3;
  for (let first = 0, end = 0; first < V; first = end) {
    end = first + 1;
    while (tied[end]) end++;
    // Two columns, or three with the middle one last in its row (a folded card).
    const cols = (end - first) % 3 === 0 && (end - first) % 2 !== 0 ? 3 : 2;
    if (cols === 3) continue;
    ROOT.forEach((share, row) => {
      const [l, r] = [first + row * 2, first + row * 2 + 1];
      if (r >= end) return;
      for (let c = 0; c < 3; c++) {
        const [a, b] = [P[l * 3 + c] ?? 0, P[r * 3 + c] ?? 0];
        const mid = (a + b) / 2;
        P[l * 3 + c] = mid + (a - mid) * share;
        P[r * 3 + c] = mid + (b - mid) * share;
      }
    });
  }
  return { ...cards, positions: P };
}

/** `cards` (a `scalpCards` mesh) without the cards that have a stray vertex. */
export function withoutStrays(cards: Mesh, stray: Stray): Mesh {
  const { positions: P, indices: T } = cards;
  const V = P.length / 3;
  const tied = tiedOf(cards);
  const at = (v: number): Vec3 => [P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0];
  const to = new Int32Array(V).fill(-1);
  let kept = 0;
  for (let first = 0, end = 0; first < V; first = end) {
    end = first + 1;
    while (tied[end]) end++;
    // Vertices 0 and 1 of a card straddle its root.
    const [l, r] = [at(first), at(first + 1)];
    const root: Vec3 = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2];
    let grows = true;
    for (let v = first; v < end && grows; v++) grows = !stray(at(v), root);
    for (let v = first; v < end && grows; v++) to[v] = kept++;
  }
  if (kept === V) return cards;
  const keep = (a: Float32Array, width: number): Float32Array =>
    a.filter((_, i) => (to[Math.floor(i / width)] ?? -1) >= 0);
  return {
    ...cards,
    positions: keep(P, 3),
    normals: keep(cards.normals, 3),
    uvs: keep(cards.uvs, 2),
    colors: keep(cards.colors, 3),
    indices: T.filter((v) => (to[v] ?? -1) >= 0).map((v) => to[v] ?? 0),
  };
}
