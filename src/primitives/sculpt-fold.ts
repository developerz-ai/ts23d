// The fold: a list of nodes evaluated in order at one point, each blended into everything before
// it by a smooth min of its own width. A node whose blend weight is exactly 1 for the running value
// passes that value through untouched (no `v + (d − v)` rounding), so it need not be evaluated at
// all when a proven bound already says so. Two such bounds, both checked here against the real
// running value, so a list gives the bits of folding every edit:
//   gate:  a node of the list is skipped at p when its bound at p is past the blend;
//   guard: the nodes a list leaves out must be past it too, else the fold answers NaN and the
//          caller takes a fuller list.
// sculpt-prune.ts builds the lists.

import type { Vec3 } from '../core/index.ts';
import { solidAt } from './sculpt-solid.ts';
import { ADD, INTER, type Node, PAINT, STROKE, SUB, valueAt } from './sculpt-tree.ts';
import { cubicMin, smoothWeight } from './sdf-ops.ts';

export interface FoldList {
  readonly nodes: readonly Node[];
  /** Per node: the group's own list, null for anything else. */
  readonly groups: readonly (FoldList | null)[];
  /**
   * STRIDE numbers per node, and the two guards once more after the last one:
   *   above, below: the guards of the nodes left out just before it: the running value d must be
   *                 under `above` and over `below`;
   *   gate, slope:  the node's own bound at distance t from the list's centre. An add is past its
   *                 blend while gate − slope · t > d, a subtract or intersect while
   *                 gate + slope · t < d, a paint or a stroke while gate − slope · t > 0.
   */
  readonly bounds: readonly number[];
  /** The least the nodes left out before the first can fold to; +Infinity when there are none. */
  readonly start: number;
  /** Every edit is in the list: there is nothing to guard. */
  readonly full: boolean;
  /** Colour before the first edit. */
  readonly base: Vec3;
}

export const STRIDE = 4;

/**
 * The complete list of `nodes`, groups included, with every gate open. A group that comes first is
 * folded from nothing into nothing, so its nodes stand in the list themselves.
 */
export function fullList(nodes: readonly Node[], base: Vec3): FoldList {
  const live = leading(nodes);
  const guards = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const open = (n: Node): number =>
    n.op === ADD || n.op === PAINT || n.op === STROKE
      ? Number.NEGATIVE_INFINITY
      : Number.POSITIVE_INFINITY;
  return {
    nodes: live,
    groups: live.map((n) => (n.kids ? fullList(n.kids, n.base) : null)),
    bounds: [...live.flatMap((n) => [...guards, open(n), 0]), ...guards],
    start: Number.POSITIVE_INFINITY,
    full: true,
    base,
  };
}

/** `nodes` from the first add on (nothing before it has anything to act on), its group opened. */
function leading(nodes: readonly Node[]): readonly Node[] {
  const live = nodes.slice(
    Math.max(
      0,
      nodes.findIndex((n) => n.op === ADD),
    ),
  );
  const kids = live[0]?.kids;
  return kids ? [...leading(kids), ...live.slice(1)] : live;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : Math.min(x, 1));
/** Smooth-min weight of `a` against `b` (1 = all a). */
const weight = (a: number, b: number, k: number): number =>
  k > 0 ? clamp01(0.5 + (0.5 * (b - a)) / k) : a < b ? 1 : 0;
/** Margin past which a bound proves the weight is exactly 1 (or 0), rounding included. */
export const slack = (d: number): number => 1e-9 * (1 + Math.abs(d));
/** Falloff width of a paint edit (0 would divide by zero). */
export const paintWidth = (n: Node): number => Math.max(n.k, 1e-9);

/**
 * The value at p, `t` metres from the list's centre; writes the blended colour into `rgb` when
 * given. NaN when a guard fails (or a field answered NaN).
 */
export function fold(list: FoldList, p: Vec3, t: number, rgb: Float64Array | null): number {
  const { nodes, groups, bounds, full } = list;
  const x = p[0];
  const y = p[1];
  const z = p[2];
  let d = Number.POSITIVE_INFINITY;
  let hush = 0;
  if (rgb) rgb.set(list.base);
  for (let i = 0, j = 0; i < nodes.length; i++, j += STRIDE) {
    if (i > 0 && !(full || holds(bounds, j, d, hush))) return Number.NaN;
    const n = nodes[i] as Node;
    const op = n.op;
    const k = n.k;
    const gate = bounds[j + 2] ?? 0;
    const drift = (bounds[j + 3] ?? 0) * t;
    if (op === PAINT) {
      if (!rgb || !n.color || n.kids || gate - drift > 0) continue;
      const w = 1 - clamp01(0.5 - valueAt(n, p) / paintWidth(n));
      if (w < 1) mix(rgb, n.color, w);
      continue;
    }
    const empty = d === Number.POSITIVE_INFINITY;
    if (n.push) {
      if (empty || gate - drift > 0) continue;
      d = n.push.apply(p, d);
      hush = slack(d);
      continue;
    }
    if (!empty && (op === ADD ? gate - drift > d + hush : gate + drift < d - hush)) continue;
    if (empty && op !== ADD) continue;
    const g = groups[i];
    const v = g
      ? fold(g, p, t, rgb ? n.rgb : null)
      : n.solid
        ? solidAt(n.solid, x, y, z)
        : n.field(p, op === INTER ? d - k - hush : Number.NEGATIVE_INFINITY);
    let w = 0;
    if (i === 0 && !full) {
      // What was dropped before this node folds to ≥ start: past the blend, so its weight is 0.
      if (!(list.start > v + k + slack(v))) return Number.NaN;
      d = n.cubic || list.start === Number.POSITIVE_INFINITY ? v : v + 0;
    } else if (empty) d = v;
    else if (n.cubic) {
      // Same folds with the C2 kernel: weight 1 past the blend width leaves d untouched.
      const b = op === SUB ? -v : v;
      const s = op === ADD ? 1 : -1;
      w = smoothWeight(s * d, s * b, k, 'cubic');
      if (w !== 1) d = s * cubicMin(s * d, s * b, k);
    } else if (op === ADD) {
      w = weight(d, v, k);
      if (w !== 1) d = v + (d - v) * w - k * w * (1 - w);
    } else {
      // subtract = smooth max(d, −v); intersect = smooth max(d, v).
      const b = op === SUB ? -v : v;
      w = weight(-d, -b, k);
      if (w !== 1) d = -(-b + (-d + b) * w - k * w * (1 - w));
    }
    hush = slack(d);
    if (!rgb || w >= 1) continue;
    if (g) {
      if (n.color || op === ADD) mix(rgb, n.rgb, w);
    } else if (n.color || op === ADD) mix(rgb, n.color ?? n.base, w);
  }
  return full || holds(bounds, nodes.length * STRIDE, d, hush) ? d : Number.NaN;
}

const holds = (bounds: readonly number[], j: number, d: number, hush: number): boolean =>
  (bounds[j] ?? 0) > d + hush && (bounds[j + 1] ?? 0) < d - hush;

const mix = (rgb: Float64Array, c: ArrayLike<number>, w: number): void => {
  for (let j = 0; j < 3; j++) rgb[j] = (c[j] ?? 0) + ((rgb[j] ?? 0) - (c[j] ?? 0)) * w;
};
