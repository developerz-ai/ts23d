// Leaf cards: small bent quads showing a painted spray of leaves, each rooted on a twig. Their normals
// lean out of the crown (`facing`), not off the card, so a crown lights as one lumpy volume instead of
// a flicker of flat faces. One-sided geometry: a `cutout` surface is double-sided in every renderer.

import {
  add,
  cellRect,
  cross,
  dot,
  type FoliageCellId,
  type MeshBuilder,
  normalize,
  scale,
  sub,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Where a spray sits on the sheet: `across` 0..1 over its width, `along` 0..1 root to tip. */
export type SprayUv = (across: number, along: number) => Vec2;

/** The leafy window of a foliage cell: x0, x1 across and y0, y1 up from the painted stem's foot. */
export function cellSpray(
  cell: FoliageCellId,
  window: readonly [number, number, number, number],
): SprayUv {
  const r = cellRect(cell);
  const [x0, x1, y0, y1] = window;
  return (x, y) => [
    r.u0 + (r.u1 - r.u0) * (x0 + (x1 - x0) * x),
    r.v0 + (r.v1 - r.v0) * (y0 + (y1 - y0) * y),
  ];
}

export interface LeafCard {
  readonly uv: SprayUv;
  readonly root: Vec3;
  /** Root to tip, full length. */
  readonly dir: Vec3;
  /** Unit vector across the card. */
  readonly side: Vec3;
  readonly width: number;
  /** Unit vector out of the crown here: what the shading follows. */
  readonly facing: Vec3;
  readonly low: Vec3;
  readonly high: Vec3;
  /** Height of the arch over its length (0 = one flat quad, two triangles). */
  readonly bend?: number;
  /** How far the corners of a flat card stand off its plane, two up and two down, over its width: folded
   * along the diagonal it is never seen edge-on as one straight line. */
  readonly fold?: number;
  /** Mirror the painting left to right. */
  readonly flip?: boolean;
}

export function leafCard(mb: MeshBuilder, c: LeafCard): void {
  const flat = normalize(cross(c.side, c.dir));
  // Wound so that whoever stands outside the crown looks at the front.
  const front = dot(flat, c.facing) >= 0 ? 1 : -1;
  const side = scale(c.side, front);
  const rows = c.bend ? [0, 0.5, 1] : [0, 1];
  // A card seen edge-on from outside shows either face, and a renderer turns the normal of a back
  // round: shaded by the crown alone it would flash black. Such a card keeps its own plane's normal.
  const face = Math.min(1, Math.abs(dot(flat, c.facing)) / 0.6);
  const lean = normalize(add(scale(c.facing, face), scale(flat, front * (1 - face))));
  const lift = scale(flat, front * (c.bend ?? 0) * Math.sqrt(dot(c.dir, c.dir)));
  const fold = scale(flat, front * (c.fold ?? 0) * c.width);
  const ids = rows.map((t) =>
    [0, 1].map((x) => {
      const mid = add(c.root, scale(c.dir, t));
      const own = add(add(mid, scale(side, (x - 0.5) * c.width)), scale(lift, 4 * t * (1 - t)));
      const p = c.fold ? add(own, scale(fold, (0.5 - x) * (4 * t - 2))) : own;
      // A little roundness across and along each card, on top of the crown's own.
      const soft = normalize(
        add(add(lean, scale(side, (x - 0.5) * 0.7)), scale(normalize(c.dir), (t - 0.5) * 0.5)),
      );
      // Never past the card's own plane: a normal on its far side would light it from behind.
      const n = normalize(
        add(soft, scale(flat, front * Math.max(0, 0.3 - front * dot(soft, flat)))),
      );
      const color = add(scale(c.low, 1 - t), scale(c.high, t));
      return mb.vertex({ p, n, uv: c.uv(c.flip ? 1 - x : x, t), color });
    }),
  );
  for (let k = 0; k + 1 < ids.length; k++) {
    const [a = 0, b = 0] = ids[k] ?? [];
    const [d = 0, e = 0] = ids[k + 1] ?? [];
    mb.tri(a, b, e);
    mb.tri(a, e, d);
  }
}

/** The card's direction and width axis for a spray growing along `dir` that shows its face to `facing`. */
export function facingSide(dir: Vec3, facing: Vec3, spare: Vec3): Vec3 {
  const d = normalize(dir);
  const flat = sub(facing, scale(d, dot(facing, d)));
  const n = dot(flat, flat) > 0.04 ? normalize(add(normalize(flat), scale(spare, 0.3))) : spare;
  const s = cross(d, n);
  return dot(s, s) > 1e-8 ? normalize(s) : spare;
}
