// Self-intersection for deformation QA: triangle pairs of one surface that cross each other (an
// edge of one pierces the other), skipping pairs that share a corner (corners welded by position,
// so split normals and UV seams still count as neighbours). The triangle tree walked against
// itself meets each pair of overlapping boxes once.

import { type BvhNodes, buildBvh, refitBvh } from './bvh-build.ts';

/** Does segment p → q (at `P[p..]`, `P[q..]`) cross the triangle at `T[a..a+9)` strictly inside
 *  both? (Möller–Trumbore.) */
export function pierces(
  P: ArrayLike<number>,
  p: number,
  q: number,
  T: ArrayLike<number>,
  a: number,
): boolean {
  const px = P[p] ?? 0;
  const py = P[p + 1] ?? 0;
  const pz = P[p + 2] ?? 0;
  const ax = T[a] ?? 0;
  const ay = T[a + 1] ?? 0;
  const az = T[a + 2] ?? 0;
  const dx = (P[q] ?? 0) - px;
  const dy = (P[q + 1] ?? 0) - py;
  const dz = (P[q + 2] ?? 0) - pz;
  const ux = (T[a + 3] ?? 0) - ax;
  const uy = (T[a + 4] ?? 0) - ay;
  const uz = (T[a + 5] ?? 0) - az;
  const vx = (T[a + 6] ?? 0) - ax;
  const vy = (T[a + 7] ?? 0) - ay;
  const vz = (T[a + 8] ?? 0) - az;
  const hx = dy * vz - dz * vy;
  const hy = dz * vx - dx * vz;
  const hz = dx * vy - dy * vx;
  const det = ux * hx + uy * hy + uz * hz;
  if (Math.abs(det) < 1e-18) return false;
  const sx = px - ax;
  const sy = py - ay;
  const sz = pz - az;
  const u = (sx * hx + sy * hy + sz * hz) / det;
  if (u <= 0 || u >= 1) return false;
  const kx = sy * uz - sz * uy;
  const ky = sz * ux - sx * uz;
  const kz = sx * uy - sy * ux;
  const v = (dx * kx + dy * ky + dz * kz) / det;
  if (v <= 0 || u + v >= 1) return false;
  const t = (vx * kx + vy * ky + vz * kz) / det;
  return t > 0 && t < 1;
}

/** Does an edge of either triangle (at T[a..], T[b..]) pierce the other? */
const trianglesCross = (T: Float32Array, a: number, b: number): boolean =>
  pierces(T, a, a + 3, T, b) ||
  pierces(T, a + 3, a + 6, T, b) ||
  pierces(T, a + 6, a, T, b) ||
  pierces(T, b, b + 3, T, a) ||
  pierces(T, b + 3, b + 6, T, a) ||
  pierces(T, b + 6, b, T, a);

/** The boxes at A[a..a+6) and B[b..b+6) meet. */
const boxesMeet = (A: Float32Array, a: number, B: Float32Array, b: number): boolean =>
  !(
    (A[a] ?? 0) > (B[b + 3] ?? 0) ||
    (B[b] ?? 0) > (A[a + 3] ?? 0) ||
    (A[a + 1] ?? 0) > (B[b + 4] ?? 0) ||
    (B[b + 1] ?? 0) > (A[a + 4] ?? 0) ||
    (A[a + 2] ?? 0) > (B[b + 5] ?? 0) ||
    (B[b + 2] ?? 0) > (A[a + 5] ?? 0)
  );

/** Every pair of slots of the tree whose boxes meet, once. */
function eachPair(
  { box, count, link, order, tri }: BvhNodes,
  visit: (i: number, j: number) => void,
) {
  const n = order.length;
  const boxes = new Float32Array(n * 6);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [tri[i * 9 + k] ?? 0, tri[i * 9 + 3 + k] ?? 0, tri[i * 9 + 6 + k] ?? 0];
      boxes[i * 6 + k] = Math.min(a, b, c);
      boxes[i * 6 + 3 + k] = Math.max(a, b, c);
    }
  const slots = (x: number, y: number): void => {
    const [xs, ys] = [link[x] ?? 0, link[y] ?? 0];
    const [xe, ye] = [xs + (count[x] ?? 0), ys + (count[y] ?? 0)];
    for (let i = xs; i < xe; i++)
      for (let j = x === y ? i + 1 : ys; j < ye; j++)
        if (boxesMeet(boxes, i * 6, boxes, j * 6)) visit(i, j);
  };
  const across = (x: number, y: number): void => {
    if (!boxesMeet(box, x * 6, box, y * 6)) return;
    if (count[x] && count[y]) slots(x, y);
    else if (count[x]) {
      across(x, y + 1);
      across(x, link[y] ?? 0);
    } else if (count[y]) {
      across(x + 1, y);
      across(link[x] ?? 0, y);
    } else {
      const [xr, yr] = [link[x] ?? 0, link[y] ?? 0];
      across(x + 1, y + 1);
      across(x + 1, yr);
      across(xr, y + 1);
      across(xr, yr);
    }
  };
  const within = (x: number): void => {
    if (count[x]) slots(x, x);
    else {
      const right = link[x] ?? 0;
      within(x + 1);
      within(right);
      across(x + 1, right);
    }
  };
  if (n > 1) within(0);
}

/**
 * Crossing triangle pairs of a surface, posed as often as asked: the triangles `indices` (three
 * vertices each), sorted into a tree at positions `rest`; `weld[v]` names the corner a vertex
 * shares with its seam duplicates.
 */
export class SelfCrossings {
  private readonly indices: Uint32Array;
  private readonly nodes: BvhNodes;
  /** Corner ids per slot of the tree, three each. */
  private readonly ids: Int32Array;

  constructor(rest: Float32Array, indices: Uint32Array, weld: Int32Array) {
    this.indices = indices;
    this.nodes = buildBvh(rest, indices);
    this.ids = new Int32Array(indices.length);
    this.nodes.order.forEach((t, i) => {
      for (let c = 0; c < 3; c++) {
        const v = indices[t * 3 + c] ?? 0;
        this.ids[i * 3 + c] = weld[v] ?? v;
      }
    });
  }

  /** The pairs that cross at rest, or with the vertices at `posed`, as triangle numbers
   *  a, b, a, b, … */
  at(posed?: Float32Array): number[] {
    const { order } = this.nodes;
    const out: number[] = [];
    this.each(posed, (i, j) => out.push(order[i] ?? 0, order[j] ?? 0));
    return out;
  }

  /** How many pairs cross, without a list of them. */
  count(posed?: Float32Array): number {
    let n = 0;
    this.each(posed, () => n++);
    return n;
  }

  private each(posed: Float32Array | undefined, visit: (i: number, j: number) => void): void {
    const nodes = posed ? refitBvh(this.nodes, posed, this.indices) : this.nodes;
    const { tri } = nodes;
    const { ids } = this;
    eachPair(nodes, (i, j) => {
      const a = ids[j * 3];
      const b = ids[j * 3 + 1];
      const c = ids[j * 3 + 2];
      for (let k = i * 3; k < i * 3 + 3; k++) {
        const id = ids[k];
        if (id === a || id === b || id === c) return;
      }
      if (trianglesCross(tri, i * 9, j * 9)) visit(i, j);
    });
  }
}

/** Corner id per vertex: the first vertex at the same position (1 µm grid). */
export function weldIds(P: ArrayLike<number>): Int32Array {
  const n = Math.floor(P.length / 3);
  const out = new Int32Array(n);
  const first = new Map<string, number>();
  for (let v = 0; v < n; v++) {
    const key = [0, 1, 2].map((k) => Math.round((P[v * 3 + k] ?? 0) * 1e6)).join();
    const f = first.get(key);
    out[v] = f ?? v;
    if (f === undefined) first.set(key, v);
  }
  return out;
}
