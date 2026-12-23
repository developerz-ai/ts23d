// Locks laid down on the head. LOD1's cards are twice as wide as LOD0's and bend in half as many
// places, so over the crown their straight steps leave the skull: the highest stood 10 mm off it where
// LOD0's stand 5.5, and against the sky they were the teeth of a comb (D1418). Dropping those cards
// leaves holes. So each vertex that stands too high is brought down along the head's own normal, more
// the higher it stands: the order of the locks stays, and so does every triangle.

import { dmath, type Field, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

export interface Laid {
  /** Where (≤ 0) hair lies on the head, metres; it takes hold over the first `EASE`. */
  readonly where: Field;
  /** No lock stands higher than this over the head, metres. */
  readonly top: number;
}

/** Up to this share of `top` a lock stays as it is. */
const FREE = 0.6;
/** Over this depth inside `where` the hold grows from none to full, metres: a lock that leaves the
 *  crown bends, it does not break. */
const EASE = 0.02;
const H = 0.0005;

/** The way out of `field` at `p`. */
function outward(field: Field, p: Vec3): Vec3 {
  const along = (x: number, y: number, z: number): number =>
    field([p[0] + x, p[1] + y, p[2] + z]) - field([p[0] - x, p[1] - y, p[2] - z]);
  const g: Vec3 = [along(H, 0, 0), along(0, H, 0), along(0, 0, H)];
  const l = dmath.hypot(g[0], g[1], g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
}

/** `cards` with no vertex higher than `top` over `head` (≤ 0 inside it) where hair lies on it. */
export function laidDown(cards: Mesh, head: Field, { where, top }: Laid): Mesh {
  const P = Float32Array.from(cards.positions);
  const free = FREE * top;
  for (let v = 0; v < P.length; v += 3) {
    const p: Vec3 = [P[v] ?? 0, P[v + 1] ?? 0, P[v + 2] ?? 0];
    const hold = Math.min(1, Math.max(0, -where(p) / EASE));
    if (hold === 0) continue;
    const high = head(p);
    if (high <= free) continue;
    const to = free + (top - free) * (1 - dmath.exp(-(high - free) / (top - free)));
    const n = outward(head, p);
    for (let c = 0; c < 3; c++) P[v + c] = (p[c] ?? 0) - (n[c] ?? 0) * (high - to) * hold;
  }
  return { ...cards, positions: P };
}
