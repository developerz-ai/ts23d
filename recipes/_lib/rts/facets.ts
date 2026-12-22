// Broken stone and crystal as what they are: convex solids bounded by flat fracture planes. `cut`
// clips a block by planes, `facets` meshes the faces with a worn rim round each one (its normals lean
// over the arris, so an edge catches light like a real chamfer without geometry for it), and
// `brokenBlock` draws a random split boulder. A ten-face rock is 20–150 triangles where an SDF needs
// thousands, and its edges stay sharp at every LOD.

import {
  add,
  cross,
  dmath,
  dot,
  type Mesh,
  MeshBuilder,
  normalize,
  type Rng,
  type StripId,
  scale,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { projectStripUV } from '../terrain/strip-inset.ts';

/** Keeps the side `n · p ≤ d`; `n` is unit. */
export interface Plane {
  readonly n: Vec3;
  readonly d: number;
}

export interface Facet {
  readonly n: Vec3;
  /** Corners, counter-clockwise from outside. */
  readonly loop: readonly Vec3[];
}

/** The plane through `at` facing `n`. */
export const plane = (n: Vec3, at: Vec3): Plane => {
  const u = normalize(n);
  return { n: u, d: dot(u, at) };
};

const EPS = 1e-7;

/** `loop` without corners that fell on their neighbour (three planes through one point). */
const distinct = (loop: readonly Vec3[]): Vec3[] =>
  loop.filter(
    (p, i) => dmath.hypot(...sub(p, loop[(i + loop.length - 1) % loop.length] as Vec3)) > 1e-5,
  );

/** One loop kept on the inner side of a plane; corners made on it are collected in `rim`. */
function clip(loop: readonly Vec3[], p: Plane, rim: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i] as Vec3;
    const b = loop[(i + 1) % loop.length] as Vec3;
    const [da, db] = [dot(p.n, a) - p.d, dot(p.n, b) - p.d];
    if (da <= EPS) out.push(a);
    // A corner is made wherever an edge goes from one side to the other, by the same measure that
    // drops its far end: a corner on the plane stays as it is.
    if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
      const c = add(a, scale(sub(b, a), da / (da - db)));
      out.push(c);
      rim.push(c);
    }
    if (Math.abs(da) <= EPS) rim.push(a);
  }
  return out;
}

/** The convex solid left of a box of half size `half` (about the origin) after every plane. */
export function cut(half: Vec3, planes: readonly Plane[]): Facet[] {
  const axes: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  // Start from a box larger than any cut, so the six box faces are planes like the others.
  const R = 4 * Math.max(...half);
  let faces: Facet[] = axes.flatMap((ax, k) =>
    [1, -1].map((s): Facet => {
      const n = scale(ax, s);
      const u = axes[(k + 1) % 3] as Vec3;
      const v = cross(n, u);
      const c = scale(n, R);
      const corner = (i: number, j: number): Vec3 => add(c, add(scale(u, i * R), scale(v, j * R)));
      return { n, loop: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] };
    }),
  );
  const box = axes.flatMap((ax, k) => [1, -1].map((s) => ({ n: scale(ax, s), d: half[k] ?? 1 })));
  for (const p of [...box, ...planes]) {
    // A plane that only touches the solid takes nothing off: a cap there would double the face it is on.
    if (!faces.some((f) => f.loop.some((q) => dot(p.n, q) - p.d > EPS))) continue;
    const rim: Vec3[] = [];
    const next = faces
      .map((f) => ({ n: f.n, loop: distinct(clip(f.loop, p, rim)) }))
      .filter((f) => f.loop.length >= 3);
    if (rim.length >= 3) {
      const c = scale(
        rim.reduce((a, b) => add(a, b), [0, 0, 0] as Vec3),
        1 / rim.length,
      );
      const u = normalize(sub(rim[0] as Vec3, c));
      const v = cross(p.n, u);
      const turn = (q: Vec3): number => dmath.atan2(dot(sub(q, c), v), dot(sub(q, c), u));
      const loop = distinct([...rim].sort((a, b) => turn(a) - turn(b)));
      if (loop.length >= 3) next.push({ n: p.n, loop });
    }
    faces = next;
  }
  return faces;
}

export interface FacetOptions {
  /** Width of the worn rim round each face (m); 0 leaves plain flat faces. */
  readonly rim: number;
  /** How far the rim's normals lean toward the neighbouring faces: 0 hard … 1 fully rounded. */
  readonly round?: number;
  readonly color: (p: Vec3, n: Vec3, onRim: boolean) => Vec3;
  readonly strip: StripId;
  /** Leave out faces nobody sees (the underside in the ground). */
  readonly skip?: (f: Facet) => boolean;
}

/** Mesh a solid's faces, each with its rim. */
export function facets(faces: readonly Facet[], o: FacetOptions): Mesh {
  const b = new MeshBuilder();
  const rect = stripRect(o.strip);
  const key = (p: Vec3): string => p.map((v) => Math.round(v * 1e4)).join();
  // A corner's round normal: the mean of the faces that meet there.
  const lean = new Map<string, Vec3>();
  for (const f of faces)
    for (const p of f.loop) lean.set(key(p), add(lean.get(key(p)) ?? [0, 0, 0], f.n));
  const round = o.round ?? 0;
  for (const f of faces) {
    if (o.skip?.(f)) continue;
    const vertex = (p: Vec3, onRim: boolean): number =>
      b.vertex({
        p,
        n:
          onRim && round > 0
            ? normalize(
                add(scale(f.n, 1 - round), scale(normalize(lean.get(key(p)) ?? f.n), round)),
              )
            : f.n,
        uv: [rect.u0, (rect.v0 + rect.v1) / 2],
        color: o.color(p, f.n, onRim),
      });
    const n = f.loop.length;
    const c = scale(
      f.loop.reduce((a, q) => add(a, q), [0, 0, 0] as Vec3),
      1 / n,
    );
    const fan = (ids: readonly number[]): void => {
      for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
    };
    if (o.rim <= 0) {
      fan(f.loop.map((p) => vertex(p, false)));
      continue;
    }
    const outer = f.loop.map((p) => vertex(p, true));
    // Toward the middle by the rim's width, never past 45 % of the way (a sliver keeps its centre).
    const inner = f.loop.map((p) => {
      const d = sub(c, p);
      const l = dmath.hypot(...d) || 1;
      return vertex(add(p, scale(d, Math.min(0.45, (1.4 * o.rim) / l))), false);
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      b.quad(outer[i] ?? 0, outer[j] ?? 0, inner[j] ?? 0, inner[i] ?? 0);
    }
    fan(inner);
  }
  return b.build();
}

export interface BrokenOptions {
  readonly rng: Rng;
  /** Outer size (m). */
  readonly size: Vec3;
  /** Fracture planes that knock its corners off: 3 a split slab, 8 a boulder. */
  readonly cuts: number;
  readonly rim: number;
  readonly color: (p: Vec3, n: Vec3, onRim: boolean) => Vec3;
  readonly strip: StripId;
  readonly skip?: (f: Facet) => boolean;
}

/** A split block about the origin: a box with its corners broken off by `cuts` planes. */
export function brokenBlock(o: BrokenOptions): Mesh {
  const half: Vec3 = [o.size[0] / 2, o.size[1] / 2, o.size[2] / 2];
  const planes = Array.from({ length: o.cuts }, (_, i): Plane => {
    // Spread round the block (golden angle), so no side stays an untouched box face.
    const a = i * 2.39996 + o.rng.range(-0.5, 0.5);
    const z = o.rng.range(-0.55, 0.85);
    const r = Math.sqrt(1 - z * z);
    const n: Vec3 = [dmath.cos(a) * r, dmath.sin(a) * r, z];
    const reach = Math.abs(n[0]) * half[0] + Math.abs(n[1]) * half[1] + Math.abs(n[2]) * half[2];
    return { n, d: reach * o.rng.range(0.6, 0.84) };
  });
  const m = facets(cut(half, planes), {
    rim: o.rim,
    round: 0.6,
    color: o.color,
    strip: o.strip,
    ...(o.skip ? { skip: o.skip } : {}),
  });
  return projectStripUV(m, o.strip, 1);
}
