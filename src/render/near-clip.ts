// What is left of a triangle that reaches behind the eye: a street the camera stands on, a floor it looks
// along. A corner behind the eye has no place in the picture, so the part before the near plane is cut
// off as one triangle or two, whose corners know where they lie in the whole one.

/** A corner in view space (`x` right, `y` up, `w` depth, metres) and its weights in the triangle. */
export interface Corner {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  /** Barycentrics of the triangle's corners 1 and 2. */
  readonly b1: number;
  readonly b2: number;
}

/** Depth of the near plane, metres. */
export const NEAR = 1e-3;

/** Where the edge from `a` to `b` meets the plane. */
function meets(a: Corner, b: Corner): Corner {
  const t = (NEAR - a.w) / (b.w - a.w);
  const at = (p: number, q: number): number => p + (q - p) * t;
  return { x: at(a.x, b.x), y: at(a.y, b.y), w: NEAR, b1: at(a.b1, b.b1), b2: at(a.b2, b.b2) };
}

/** The part of the triangle before the near plane, as triangles that turn the way it does. */
export function beforeEye(corners: readonly [Corner, Corner, Corner]): [Corner, Corner, Corner][] {
  const kept: Corner[] = [];
  corners.forEach((c, k) => {
    const next = corners[(k + 1) % 3] ?? c;
    if (c.w >= NEAR) kept.push(c);
    // From the same end whichever way the edge runs: two triangles that share it must meet in one point.
    if (c.w >= NEAR !== next.w >= NEAR) kept.push(c.w < next.w ? meets(c, next) : meets(next, c));
  });
  const [a, b, c, d] = kept;
  if (!a || !b || !c) return [];
  return d
    ? [
        [a, b, c],
        [a, c, d],
      ]
    : [[a, b, c]];
}
