// Small geometry the three arms share. Everything is a quilt: a grid of points, each carrying its own
// metres along and across the material, so wood grain follows a curved haft and a ground blade
// keeps its scratches lengthwise.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  type Vec2,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { hash } from '../_lib/surface/noise.ts';
import { type Board, cutToBoard } from '../_lib/surface/sheet-map.ts';

export const smooth01 = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Straight lines through `[x, y]` knots, x ascending; `round` eases between them. */
export function along(knots: readonly Vec2[], x: number, round = false): number {
  const i = knots.findIndex((k) => k[0] >= x);
  if (i === -1) return knots.at(-1)?.[1] ?? 0;
  const b = knots[i] ?? [0, 0];
  const a = knots[i - 1] ?? b;
  if (b[0] === a[0]) return b[1];
  const t = (x - a[0]) / (b[0] - a[0]);
  return mix(a[1], b[1], round ? smooth01(t) : t);
}

/** Random walk in −1..1 along a length, features `size` long. */
export function wander(d: number, size: number, seed: number): number {
  const i = Math.floor(d / size);
  const t = smooth01(d / size - i);
  return 2 * mix(hash(i, 7, seed), hash(i + 1, 7, seed), t) - 1;
}

/** A point and where it lies on the material: metres along the grain, metres across. */
export interface Stitch {
  readonly p: Vec3;
  readonly m: Vec2;
}

/** Faces between rows of points; (next in row) × (next row) points out of the surface. */
export function quilt(rows: readonly (readonly Stitch[])[]): Mesh {
  const b = new MeshBuilder();
  const same = (a: Stitch, c: Stitch): boolean =>
    Math.abs(a.p[0] - c.p[0]) + Math.abs(a.p[1] - c.p[1]) + Math.abs(a.p[2] - c.p[2]) < 2e-6;
  const tri = (...s: readonly [Stitch, Stitch, Stitch]): void => {
    if (same(s[0], s[1]) || same(s[1], s[2]) || same(s[2], s[0])) return;
    const [i, j, k] = s.map((v) => b.vertex({ p: v.p, n: [0, 0, 1], uv: v.m, color: [1, 1, 1] }));
    b.tri(i ?? 0, j ?? 0, k ?? 0);
  };
  rows.forEach((row, i) => {
    const next = rows[i + 1] ?? [];
    row.forEach((a, k) => {
      const [c, d, e] = [row[k + 1], next[k + 1], next[k]];
      if (!c || !d || !e) return;
      tri(a, c, d);
      tri(a, d, e);
    });
  });
  return b.build();
}

/** Rows of a tube from its rings of points: metres run along it and around it. */
export const tube = (rings: readonly (readonly Vec3[])[], run: readonly number[]): Stitch[][] =>
  rings.map((ring, i) => {
    let around = 0;
    return [...ring, ring[0] ?? [0, 0, 0]].map((p, k) => {
      const q = ring[k - 1];
      if (q) around += dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      return { p, m: [run[i] ?? 0, around] };
    });
  });

/** A flat lid on a ring of points, seen counter-clockwise from outside. */
export function cap(ring: readonly Vec3[], metres: (p: Vec3) => Vec2): Mesh {
  const sum = ring.reduce<Vec3>((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]);
  const c: Vec3 = [sum[0] / ring.length, sum[1] / ring.length, sum[2] / ring.length];
  const closed = [...ring, ring[0] ?? c];
  const stitch = (p: Vec3): Stitch => ({ p, m: metres(p) });
  return quilt([closed.map(stitch), closed.map(() => stitch(c))]);
}

/** The same mesh with a colour per point, linear RGB, clamped to 0..1. */
export function tinted(mesh: Mesh, tint: (p: Vec3) => number | Vec3): Mesh {
  const colors = new Float32Array(mesh.colors.length);
  for (let i = 0; i < colors.length; i += 3) {
    const [x, y, z] = mesh.positions.subarray(i, i + 3);
    const c = tint([x ?? 0, y ?? 0, z ?? 0]);
    const rgb = typeof c === 'number' ? [c, c, c] : c;
    for (let k = 0; k < 3; k++) colors[i + k] = Math.min(1, Math.max(0, rgb[k] ?? 0));
  }
  return { ...mesh, colors };
}

/** Texture at true scale, then shading that follows the big faces. */
export function dressed(
  mesh: Mesh,
  o: {
    readonly board: Board;
    readonly hardAngle: number;
    readonly lod: number;
    readonly metres?: (p: Vec3, faceNormal: Vec3, own: Vec2) => Vec2;
  },
): Mesh {
  const spread = ([1, 2, 9] as const)[o.lod] ?? 1;
  const mapped = cutToBoard(mesh, o.board, o.metres ?? ((_p, _n, own) => own), [1, spread]);
  return weightedNormals(mapped, { hardAngle: o.hardAngle });
}

/** `n` spots along [lo, hi], never two in the same place. */
export const spots = (rng: Rng, n: number, lo: number, hi: number): number[] =>
  Array.from({ length: n }, (_, i) => lo + ((i + rng.range(0.15, 0.85)) / n) * (hi - lo));
