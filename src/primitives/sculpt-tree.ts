// The edit list compiled into a tree: one node per edit, groups holding their own list, each with
// the shape it evaluates and a proven bound of that value over any cube (sculpt-span.ts). The fold
// over the tree is sculpt-fold.ts; dropping the nodes a cube cannot see is sculpt-prune.ts.

import { dmath, type Vec3 } from '../core/index.ts';
import { invalid } from './check.ts';
import { isAdd, isPush, type SculptEdit } from './sculpt-edit.ts';
import { fieldShape } from './sculpt-field.ts';
import { sculptShape, shapeSpan } from './sculpt-shape.ts';
import { type Solid, solidAt } from './sculpt-solid.ts';
import { type SpanOf, sphereSpan, unbounded } from './sculpt-span.ts';
import { type CompiledStroke, compileStroke } from './sculpt-stroke.ts';
import type { BlendKernel } from './sdf-ops.ts';
import { compileVdm } from './vdm.ts';

export const ADD = 0;
export const SUB = 1;
export const INTER = 2;
export const PAINT = 3;
export const STROKE = 4;
const OPS = { add: ADD, subtract: SUB, intersect: INTER, paint: PAINT } as const;

/** A stroke or stamp: `mirror` = its influence sphere counts on both sides of y = 0. */
export interface Push extends CompiledStroke {
  readonly mirror: boolean;
}

export interface Node {
  readonly op: number;
  /** Blend width; for a stroke, its depth (how far it can lower the value). */
  readonly k: number;
  /** C2 blend kernel instead of the quadratic one. */
  readonly cubic: boolean;
  /** Shapes: the numbers `solidAt` reads; null for every other node. */
  readonly solid: Solid | null;
  /** Ready-made fields: the value at p, or anything ≤ `enough` once it is known to be. */
  readonly field: (p: Vec3, enough: number) => number;
  /** Strokes and stamps: what they do to the running value; null for every other node. */
  readonly push: Push | null;
  /** Groups: the edits folded on their own first; null for every other node. */
  readonly kids: readonly Node[] | null;
  /** Bounds of the value over a cube; for a stroke, of the distance to its influence sphere. */
  readonly span: SpanOf;
  /** The edit's own colour, or null. */
  readonly color: Vec3 | null;
  /** Colour of an edit that gives none; a group's own edits' (its scratch buffer follows). */
  readonly base: Vec3;
  readonly rgb: Float64Array;
}

const nothing = (): number => 0;

/** Every node built in one property order: the fold loop stays monomorphic (one hidden class). */
const node = (
  op: number,
  k: number,
  base: Vec3,
  o: Partial<Omit<Node, 'op' | 'k' | 'base' | 'rgb'>>,
): Node => ({
  op,
  k,
  cubic: o.cubic ?? false,
  solid: o.solid ?? null,
  field: o.field ?? nothing,
  push: o.push ?? null,
  kids: o.kids ?? null,
  span: o.span ?? unbounded,
  color: o.color ?? null,
  base,
  rgb: new Float64Array(3),
});

export function compile(
  edits: readonly SculptEdit[],
  base: Vec3,
  mirror: boolean,
  path = 'sculpt',
  kernel: BlendKernel = 'quad',
): Node[] {
  if (!edits.some((e) => !isPush(e) && isAdd(e)))
    invalid(`${path} has no add edits, so nothing to carve from`, "make the first edit op: 'add'");
  return edits.map((e, i): Node => {
    const m = e.mirror ?? mirror;
    if ('stroke' in e || 'vdm' in e) {
      // A VDM stamp compiles to the same displacement contract as a stroke (mirror baked in).
      const s =
        'vdm' in e
          ? compileVdm(e, `${path} edit ${i} (vdm)`, m)
          : { ...compileStroke(e, `${path} edit ${i} (${e.stroke} stroke)`, m), depth: e.depth };
      const both = !('vdm' in e) && m;
      const size = s.r + Math.abs(s.c[0]) + Math.abs(s.c[1]) + Math.abs(s.c[2]);
      return node(STROKE, s.depth, base, {
        push: { ...s, mirror: both },
        span: sphereSpan(s.c, s.r, both, size),
      });
    }
    const op = OPS[e.op ?? 'add'];
    const k = e.blend ?? 0;
    if (!(k >= 0 && Number.isFinite(k)))
      invalid(
        `${path} edit ${i}: blend is ${e.blend}`,
        'use a blend radius ≥ 0 m (0.01 = 1 cm fillet)',
      );
    const kern = e.kernel ?? kernel;
    const color = e.color ?? null;
    const cubic = kern === 'cubic';
    if ('group' in e) {
      const kids = compile(e.group, e.color ?? base, m, `${path} group ${i}`, kern);
      return node(op, k, e.color ?? base, { cubic, kids, color });
    }
    if ('field' in e)
      return node(op, k, base, {
        cubic,
        color,
        ...fieldShape(e, m, `${path} edit ${i} (field)`),
      });
    const solid = sculptShape(e, i, m);
    return node(op, k, base, { cubic, color, solid, span: shapeSpan(e, solid) });
  });
}

/** The value at p of a shape or a ready-made field. */
export const valueAt = (n: Node, p: Vec3): number =>
  n.solid ? solidAt(n.solid, p[0], p[1], p[2]) : n.field(p, Number.NEGATIVE_INFINITY);

/** The steepest slope a field edit declares, groups included (0 without any). Paint moves no surface. */
export const declaredSlope = (edits: readonly SculptEdit[]): number =>
  edits.reduce(
    (m, e) =>
      'op' in e && e.op === 'paint'
        ? m
        : Math.max(
            m,
            'group' in e ? declaredSlope(e.group) : 'field' in e ? (e.lipschitz ?? 0) : 0,
          ),
    0,
  );

const pushesOf = (nodes: readonly Node[]): Push[] =>
  nodes.flatMap((n) => (n.push ? [n.push] : n.kids ? pushesOf(n.kids) : []));

/**
 * The most the strokes and stamps of a compiled tree can add to the field's slope (0 without any).
 * Each acts only inside its influence sphere, so the pushes at one point all overlap one another:
 * no point gets more than some push together with every other whose sphere meets its own.
 */
export function lipschitzExtra(nodes: readonly Node[]): number {
  const all = pushesOf(nodes);
  // Every pair, so the common case comes first: too far apart along x (by a hair more than `meet`
  // asks), on two flat arrays.
  const x = Float64Array.from(all, (p) => p.c[0]);
  const r = Float64Array.from(all, (p) => p.r * (1 + 1e-9));
  let most = 0;
  all.forEach((a, i) => {
    const [ax, ar] = [x[i] ?? 0, r[i] ?? 0];
    let sum = 0;
    for (let j = 0; j < all.length; j++) {
      if (Math.abs(ax - (x[j] ?? 0)) > (ar + (r[j] ?? 0)) * (1 + 1e-9)) continue;
      const b = all[j];
      if (b && meet(a, b)) sum += b.extra;
    }
    most = Math.max(most, sum);
  });
  return most;
}

/** Whether two influence spheres (or a mirror copy of one) touch. */
function meet(a: Push, b: Push): boolean {
  const [dx, dz] = [a.c[0] - b.c[0], a.c[2] - b.c[2]];
  const dy =
    a.mirror || b.mirror
      ? Math.min(Math.abs(a.c[1] - b.c[1]), Math.abs(a.c[1] + b.c[1]))
      : a.c[1] - b.c[1];
  return dmath.hypot(dx, dy, dz) <= (a.r + b.r) * (1 + 1e-9);
}
