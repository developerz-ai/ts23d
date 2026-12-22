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

interface Card {
  /** Its vertices: `first` up to, not with, `end`. */
  readonly first: number;
  readonly end: number;
  readonly cols: 2 | 3;
}

/** The cards of a mesh: a card's vertices follow one another, and its triangles tie them together.
 *  A folded one has three columns, the middle last in its row, so its quads reach further ahead
 *  than the next row's two sides. (The count of vertices does not tell: 12 are six rows or four.) */
function* cardsOf(cards: Mesh): Generator<Card> {
  const { positions: P, indices: T } = cards;
  const V = P.length / 3;
  const tied = new Uint8Array(V);
  const folded = new Uint8Array(V);
  for (let t = 0; t < T.length; t += 3) {
    const [a = 0, b = 0, c = 0] = [T[t], T[t + 1], T[t + 2]];
    const [lo, hi] = [Math.min(a, b, c), Math.max(a, b, c)];
    tied.fill(1, lo + 1, hi + 1);
    if (hi - lo > 3) folded[lo] = 1;
  }
  for (let first = 0, end = 0; first < V; first = end) {
    end = first + 1;
    while (tied[end]) end++;
    yield { first, end, cols: folded[first] ? 3 : 2 };
  }
}

/** Shares of its width a card keeps at its root row and the next. */
const ROOT = [0.3, 0.75] as const;

/** `cards` with each root end drawn in to a point (a folded card is left as it is): hair springs from a few follicles. A card is as
 *  wide at its root as anywhere, and where no card in front covers it, that end is a square tile. */
export function pointedRoots(cards: Mesh): Mesh {
  const P = Float32Array.from(cards.positions);
  for (const { first, end, cols } of cardsOf(cards)) {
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
  const at = (v: number): Vec3 => [P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0];
  const to = new Int32Array(V).fill(-1);
  let kept = 0;
  for (const { first, end } of cardsOf(cards)) {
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
