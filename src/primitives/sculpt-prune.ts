// The short lists: space is cut into an octree of cubes on demand, and each cube keeps only the
// nodes that can change the value somewhere inside it. A node leaves a cube's list when its proven
// bounds over the cube (sculpt-span.ts) put it past its blend from the running value. The running
// value itself is only GUESSED, from the cube's centre, so every node left out is covered by a
// guard, and the fold checks the guards against the real value at each point (sculpt-fold.ts). A
// wrong guess costs time (the parent's fuller list answers), never a bit of the result.

import type { Vec3 } from '../core/index.ts';
import { type FoldList, fold, paintWidth, STRIDE, slack } from './sculpt-fold.ts';
import { newSpan, type Span, SQRT3 } from './sculpt-span.ts';
import { ADD, type Node, PAINT, SUB, valueAt } from './sculpt-tree.ts';
import { smoothMin } from './sdf-ops.ts';

/**
 * Points an eighth of a cube is asked for before it gets its own list: cutting a list costs a few
 * folds of it, and queries come in clusters (a grid row, six gradient taps). Below 16 (four bits).
 */
const SPLIT_AFTER = 6;
/** A list this short is not worth cutting. */
const SHORT = 2;
const MAX_DEPTH = 14;
/**
 * Cubes a field holds before it drops them all and starts again: about 1 kB each, and an asset
 * folds dozens of fields. A mesher works through space, so what it left behind is not asked again
 * (dropping costs a hero sculpt some 5% more cubes; holding them all cost it hundreds of MB).
 */
const CUBES_KEPT = 1 << 12;
/** Likewise the nodes all its lists hold together (some 50 bytes each), where many edits overlap. */
const NODES_KEPT = 1 << 18;
/** The root cube's half-edge per metre of the longest side: probes reach past the bounds. */
const ROOM = 0.75;
/** How far the running value is guessed to stray from its value at the centre, per metre. */
const STRAY = 1;

/** A cube's list, its value at the centre and what it can fold to elsewhere (as in Span). */
export interface CubeList extends FoldList {
  readonly at: number;
  readonly lo: number;
  readonly near: number;
  readonly slope: number;
}

interface Cube {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly half: number;
  readonly depth: number;
  readonly parent: Cube | null;
  readonly list: FoldList;
  /** Nodes in the list, its groups' included. */
  readonly size: number;
  readonly eighths: (Cube | null)[];
  /** Points each eighth was asked for, four bits per eighth. */
  asked: number;
}

const sizeOf = (l: FoldList): number =>
  l.nodes.length + l.groups.reduce((n, g) => n + (g ? sizeOf(g) : 0), 0);

const cube = (c: Vec3, half: number, parent: Cube | null, list: FoldList): Cube => ({
  x: c[0],
  y: c[1],
  z: c[2],
  half,
  depth: parent ? parent.depth + 1 : 0,
  parent,
  list,
  size: sizeOf(list),
  eighths: [null, null, null, null, null, null, null, null],
  asked: 0,
});

/** The part of `list` that matters in the cube of half-edge `a` round `c`. */
export function narrow(list: FoldList, c: Vec3, a: number): CubeList {
  let nodes: Node[] = [];
  let groups: (FoldList | null)[] = [];
  let bounds: number[] = [];
  let start = list.start;
  // The guessed running value at the centre, and its proven floor over the cube (as in Span).
  let at = Number.POSITIVE_INFINITY;
  let lo = list.start;
  let near = list.start;
  let slope = 0;
  let stray = STRAY;
  // Guards of the nodes left out since the last one kept.
  let above = Number.POSITIVE_INFINITY;
  let below = Number.NEGATIVE_INFINITY;
  const leaveOut = (guard: number): void => {
    above = Math.min(above, guard);
    // smin(d, v, k) ≥ min(d, v − k), and v − k ≥ guard.
    lo = Math.min(lo, guard);
    near = Math.min(near, guard);
  };
  const reach = a * SQRT3;
  const s = newSpan();
  for (let i = 0; i <= list.nodes.length; i++) {
    leaveOut(list.bounds[i * STRIDE] ?? Number.POSITIVE_INFINITY);
    below = Math.max(below, list.bounds[i * STRIDE + 1] ?? Number.NEGATIVE_INFINITY);
    const n = list.nodes[i];
    if (!n) break;
    const g = list.groups[i];
    const sub = g ? narrow(g, c, a) : null;
    if (sub) groupSpan(sub, reach, s);
    else n.span(c, a, s);
    const k = n.k;
    const kernel = n.cubic ? 'cubic' : 'quad';
    const margin = stray * reach;
    // Bound of the node at distance t from the centre: the sloped one, or the flat one where that
    // is the tighter at a typical distance.
    const flat = s.near - 0.5 * s.slope * reach < s.lo;
    let gate = flat ? s.lo : s.near;
    let tilt = flat ? 0 : s.slope;
    if (n.op === ADD) {
      if (nodes.length > 0 && s.lo - k > at + margin) {
        leaveOut(s.lo - k);
        continue;
      }
      const v = centre(n, c, s);
      if (nodes.length > 0 && lo > v + k + margin) {
        // Everything so far stays past this node's blend: the fold can start here.
        nodes = [];
        groups = [];
        bounds = [];
        above = Number.POSITIVE_INFINITY;
        below = Number.NEGATIVE_INFINITY;
        start = lo;
      }
      const first = lo === Number.POSITIVE_INFINITY;
      at = nodes.length === 0 ? v : smoothMin(at, v, k, kernel);
      lo = first ? s.lo : smoothMin(lo, s.lo, k, kernel);
      near = first ? s.near : smoothMin(near, s.near, k, kernel);
      slope = Math.max(slope, s.slope);
      gate -= k;
    } else if (n.push) {
      if (s.lo > 0) continue;
      at = n.push.apply(c, at);
      lo -= k;
      near -= k;
      stray += n.push.extra;
    } else if (n.op === PAINT) {
      const width = paintWidth(n);
      gate -= width / 2 + slack(width);
      if (s.lo - width / 2 - slack(width) > 0) continue;
    } else {
      // Smooth max(d, w), w = −v (subtract) or v (intersect): d keeps weight 1 while w ≤ d − k.
      const cut = n.op === SUB;
      const most = (cut ? -s.lo : s.hi) + k;
      if (most < at - margin) {
        below = Math.max(below, most);
        continue;
      }
      const v = centre(n, c, s);
      at = -smoothMin(-at, cut ? v : -v, k, kernel);
      lo = Math.max(lo, cut ? -s.hi : s.lo);
      near = Math.max(near, cut ? -s.far : s.near);
      slope = Math.max(slope, s.slope);
      gate = (cut ? -gate : s.far) + k;
      if (!cut) tilt = s.slope;
    }
    nodes.push(n);
    groups.push(sub);
    bounds.push(above, below, gate, tilt);
    above = Number.POSITIVE_INFINITY;
    below = Number.NEGATIVE_INFINITY;
  }
  bounds.push(above, below);
  return {
    nodes,
    groups,
    bounds,
    start,
    full: false,
    base: list.base,
    at,
    lo,
    near,
    slope,
  };
}

const centre = (n: Node, c: Vec3, s: Span): number => (Number.isNaN(s.at) ? valueAt(n, c) : s.at);

/** A group's bounds, from its own list's; nothing bounds it from above. */
function groupSpan(g: CubeList, reach: number, out: Span): void {
  out.at = g.at;
  out.near = g.near;
  out.slope = g.slope;
  out.lo = Math.max(g.lo, g.near - g.slope * reach);
  out.far = Number.POSITIVE_INFINITY;
  out.hi = Number.POSITIVE_INFINITY;
}

/** The cube's eighth `i`: bit 0 = +x, bit 1 = +y, bit 2 = +z. */
function eighth(q: Cube, i: number): Cube {
  const half = q.half / 2;
  const c: Vec3 = [
    q.x + (i & 1 ? half : -half),
    q.y + (i & 2 ? half : -half),
    q.z + (i & 4 ? half : -half),
  ];
  return cube(c, half, q, narrow(q.list, c, half));
}

const inside = (q: Cube, p: Vec3): boolean =>
  Math.abs(p[0] - q.x) <= q.half &&
  Math.abs(p[1] - q.y) <= q.half &&
  Math.abs(p[2] - q.z) <= q.half;

/** The fold of `full`, bit for bit, by the short list of the cube p lies in. */
export function prunedFold(
  full: FoldList,
  [lo, hi]: readonly [Vec3, Vec3],
  kept = CUBES_KEPT,
): (p: Vec3, rgb: Float64Array | null) => number {
  const half = ROOM * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const c: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const root = cube(c, half, null, full);
  let last = root;
  let cubes = 0;
  let held = 0;
  return (p, rgb) => {
    if (!inside(root, p)) return fold(full, p, 0, rgb);
    if (cubes >= kept || held >= NODES_KEPT) {
      root.eighths.fill(null);
      root.asked = 0;
      last = root;
      cubes = 0;
      held = 0;
    }
    let q = inside(last, p) ? last : root;
    while (q.size > SHORT && q.depth < MAX_DEPTH) {
      const i = (p[0] > q.x ? 1 : 0) + (p[1] > q.y ? 2 : 0) + (p[2] > q.z ? 4 : 0);
      let next = q.eighths[i] ?? null;
      if (!next) {
        if (((q.asked >>> (i * 4)) & 15) < SPLIT_AFTER) {
          q.asked += 1 << (i * 4);
          break;
        }
        next = eighth(q, i);
        q.eighths[i] = next;
        cubes++;
        held += next.size;
      }
      q = next;
    }
    last = q;
    for (let r: Cube | null = q; r; r = r.parent) {
      const dx = p[0] - r.x;
      const dy = p[1] - r.y;
      const dz = p[2] - r.z;
      const d = fold(r.list, p, Math.sqrt(dx * dx + dy * dy + dz * dz), rgb);
      if (!Number.isNaN(d)) return d;
    }
    return Number.NaN;
  };
}
