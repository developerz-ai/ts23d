// Binned surface-area-heuristic split for the path tracer's BVH (bvh-build.ts): bin the triangles'
// centroids along all three axes in one pass, sweep both ways for the cheapest left/right
// partition, or say "make a leaf". Deterministic: fixed bins, axes in order, the first of equal
// costs wins.

/** Triangles per leaf below which no split is tried. */
export const LEAF = 4;
export const BINS = 12;

/** Per axis and bin: min xyz, max xyz of the binned triangles; and their number. */
const binBox = new Float64Array(3 * BINS * 6);
const binN = new Int32Array(3 * BINS);
const rightArea = new Float64Array(BINS);
const rightN = new Int32Array(BINS);
/** The box a sweep grows: min xyz, max xyz. */
const acc = new Float64Array(6);

/** Where to split: the axis and the last bin that goes left. */
export interface Split {
  axis: number;
  at: number;
}

const wipe = (b: Float64Array): void => {
  for (let i = 0; i < b.length; i += 6) {
    b[i] = Infinity;
    b[i + 1] = Infinity;
    b[i + 2] = Infinity;
    b[i + 3] = -Infinity;
    b[i + 4] = -Infinity;
    b[i + 5] = -Infinity;
  }
};

/** Grow the box at `a[i…]` by the box at `b[j…]`. */
export function grow(a: Float64Array, i: number, b: ArrayLike<number>, j: number): void {
  for (let k = 0; k < 3; k++) {
    const lo = b[j + k] ?? 0;
    const hi = b[j + 3 + k] ?? 0;
    if (lo < (a[i + k] ?? 0)) a[i + k] = lo;
    if (hi > (a[i + 3 + k] ?? 0)) a[i + 3 + k] = hi;
  }
}

/** Half the surface area of the box at `b[o…]`. */
export function boxArea(b: ArrayLike<number>, o: number): number {
  const x = (b[o + 3] ?? 0) - (b[o] ?? 0);
  const y = (b[o + 4] ?? 0) - (b[o + 1] ?? 0);
  const z = (b[o + 5] ?? 0) - (b[o + 2] ?? 0);
  return x * y + y * z + z * x;
}

/** Bin of a centroid coordinate `d` past the low end, at `scale` bins per metre. */
export const binOf = (d: number, scale: number): number =>
  Math.min(BINS - 1, Math.floor(d * scale));

/**
 * Best split of the triangles `o[start…end)` by the surface-area heuristic into `out`; false:
 * make a leaf. `tb` holds a box per triangle, `cen` its centroid, `span` the centroids' bounds
 * (min xyz, max xyz) and `parent` the node's area.
 */
export function sahSplit(
  o: Int32Array,
  start: number,
  end: number,
  tb: Float32Array,
  cen: Float64Array,
  span: Float64Array,
  parent: number,
  out: Split,
): boolean {
  const n = end - start;
  const x0 = span[0] ?? 0;
  const y0 = span[1] ?? 0;
  const z0 = span[2] ?? 0;
  const ex = (span[3] ?? 0) - x0;
  const ey = (span[4] ?? 0) - y0;
  const ez = (span[5] ?? 0) - z0;
  // A flat axis puts every triangle in its first bin: no split of it has two sides.
  const sx = ex > 1e-12 ? BINS / ex : 0;
  const sy = ey > 1e-12 ? BINS / ey : 0;
  const sz = ez > 1e-12 ? BINS / ez : 0;
  wipe(binBox);
  binN.fill(0);
  for (let i = start; i < end; i++) {
    const t = o[i] ?? 0;
    const bx = binOf((cen[t * 3] ?? 0) - x0, sx);
    const by = BINS + binOf((cen[t * 3 + 1] ?? 0) - y0, sy);
    const bz = BINS * 2 + binOf((cen[t * 3 + 2] ?? 0) - z0, sz);
    binN[bx] = (binN[bx] ?? 0) + 1;
    binN[by] = (binN[by] ?? 0) + 1;
    binN[bz] = (binN[bz] ?? 0) + 1;
    grow(binBox, bx * 6, tb, t * 6);
    grow(binBox, by * 6, tb, t * 6);
    grow(binBox, bz * 6, tb, t * 6);
  }
  let best = n * parent;
  let found = false;
  for (let axis = 0; axis < 3; axis++) {
    const row = axis * BINS;
    wipe(acc);
    let cnt = 0;
    for (let b = BINS - 1; b > 0; b--) {
      const m = binN[row + b] ?? 0;
      if (m > 0) {
        cnt += m;
        grow(acc, 0, binBox, (row + b) * 6);
      }
      rightN[b] = cnt;
      rightArea[b] = cnt > 0 ? boxArea(acc, 0) : 0;
    }
    wipe(acc);
    cnt = 0;
    for (let b = 0; b < BINS - 1; b++) {
      const m = binN[row + b] ?? 0;
      // An empty bin leaves both sides, and so the cost, as they were.
      if (m === 0) continue;
      cnt += m;
      grow(acc, 0, binBox, (row + b) * 6);
      const nr = rightN[b + 1] ?? 0;
      if (nr === 0) break;
      const cost = boxArea(acc, 0) * cnt + (rightArea[b + 1] ?? 0) * nr + parent * 0.125;
      if (cost < best) {
        best = cost;
        found = true;
        out.axis = axis;
        out.at = b;
      }
    }
  }
  // Nothing beats a leaf: keep it unless it is too big to scan, then split by count.
  if (found || n <= LEAF * 4) return found;
  let axis = 0;
  let wide = ex;
  if (ey > wide) {
    axis = 1;
    wide = ey;
  }
  if (ez > wide) {
    axis = 2;
    wide = ez;
  }
  out.axis = axis;
  out.at = wide > 0 ? (BINS >> 1) - 1 : -1;
  return true;
}
