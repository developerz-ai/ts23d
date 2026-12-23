// Where on the animal each texel of a model body's map lies: the mesh's triangles rasterised in
// UV space at the map's own size. A mask is then a function of position in metres (asset frame),
// never of UV islands, so it crosses seams and reads the same on every LOD, which share the maps.
// The TypeScript twin of KIT in _lib/creature/texture-paint.ts, for work done after the import.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';

export interface Surface {
  /** Texels along the map's edge. */
  readonly size: number;
  /** Metres, 3 per texel; NaN off the islands. */
  readonly at: Float32Array;
  /** The triangle under each texel; -1 off the islands. */
  readonly tri: Int32Array;
  /** The texel itself; for one of the padding, the island's texel whose place and triangle it
   *  copies. */
  readonly root: Int32Array;
  /** From an island's texel through all its copies, in no order; -1 ends the chain. */
  readonly next: Int32Array;
  /** The box round every RUN texels of the map, 6 numbers each: lets a brush pass over the rest. */
  readonly runs: Float32Array;
  readonly mesh: Mesh;
  /** `frameOf` by triangle, each worked out the first time it is asked for. */
  readonly frames: Map<number, Frame>;
}

/** Unit vectors on the animal along the map's right and up. */
export type Frame = readonly [right: Vec3, up: Vec3];

/** Two corners, metres: a brush that is told where it paints visits no texel outside. */
export interface Box {
  readonly lo: Vec3;
  readonly hi: Vec3;
}
const FAR = Number.POSITIVE_INFINITY;
export const EVERYWHERE: Box = { lo: [-FAR, -FAR, -FAR], hi: [FAR, FAR, FAR] };

type Span = readonly [from: number, to: number];
const ALL: Span = [-FAR, FAR];
/** A box from its spans; an axis left out has no end. A micron wider: a brush that computes the
 *  same edge another way round may still touch what lies on it. */
export function boxed(o: { readonly x?: Span; readonly y?: Span; readonly z?: Span }): Box {
  const [x, y, z] = [o.x ?? ALL, o.y ?? ALL, o.z ?? ALL];
  return {
    lo: [x[0] - 1e-6, y[0] - 1e-6, z[0] - 1e-6],
    hi: [x[1] + 1e-6, y[1] + 1e-6, z[1] + 1e-6],
  };
}

/** The box round some texels; -1 is none. */
export function boxOf(s: Surface, texels: Iterable<number>): Box {
  let [x0, y0, z0] = EVERYWHERE.hi;
  let [x1, y1, z1] = EVERYWHERE.lo;
  for (const t of texels) {
    if (t < 0) continue;
    const [x, y, z] = point(s, t);
    [x0, y0, z0] = [Math.min(x0, x), Math.min(y0, y), Math.min(z0, z)];
    [x1, y1, z1] = [Math.max(x1, x), Math.max(y1, y), Math.max(z1, z)];
  }
  return { lo: [x0, y0, z0], hi: [x1, y1, z1] };
}

/** One number per cell of a grid: a creature is under ±65 536 cells from the origin on every axis. */
export const cellKey = (x: number, y: number, z: number): number =>
  ((x + SPAN / 2) * SPAN + y + SPAN / 2) * SPAN + z + SPAN / 2;
const SPAN = 131_072;

export const RUN = 64;

/** Texels the islands grow by, so paint reaches under the bake's bleed. */
const MARGIN = 12;

export function surfaceOf(mesh: Mesh, size: number): Surface {
  const at = new Float32Array(size * size * 3).fill(Number.NaN);
  const tri = new Int32Array(size * size).fill(-1);
  /** 1: the texel's middle lies in its triangle, not only within the slack round it. */
  const covered = new Uint8Array(size * size);
  const { positions, uvs, indices: T } = mesh;
  const P = (v: number, k: number): number => positions[v * 3 + k] ?? 0;
  const texel = (v: number, k: number): number => (uvs[v * 2 + k] ?? 0) * size - 0.5;
  for (let t = 0; t < T.length; t += 3) {
    const v0 = T[t] ?? 0;
    const v1 = T[t + 1] ?? 0;
    const v2 = T[t + 2] ?? 0;
    const x0 = texel(v0, 0);
    const x1 = texel(v1, 0);
    const x2 = texel(v2, 0);
    const y0 = texel(v0, 1);
    const y1 = texel(v1, 1);
    const y2 = texel(v2, 1);
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(d) < 1e-9) continue;
    const slack = 0.75 / (Math.sqrt(Math.abs(d)) + 1);
    const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1);
    const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1);
    const xb = Math.min(Math.max(x0, x1, x2) + 1, size - 1);
    const yb = Math.min(Math.max(y0, y1, y2) + 1, size - 1);
    const [p0x, p0y, p0z] = [P(v0, 0), P(v0, 1), P(v0, 2)];
    const [p1x, p1y, p1z] = [P(v1, 0), P(v1, 1), P(v1, 2)];
    const [p2x, p2y, p2z] = [P(v2, 0), P(v2, 1), P(v2, 2)];
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
        const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
        const c = 1 - a - b;
        if (a < -slack || b < -slack || c < -slack) continue;
        const o = y * size + x;
        const within = a >= 0 && b >= 0 && c >= 0;
        if (covered[o] === 1 && !within) continue;
        if (within) covered[o] = 1;
        tri[o] = t / 3;
        at[o * 3] = a * p0x + b * p1x + c * p2x;
        at[o * 3 + 1] = a * p0y + b * p1y + c * p2y;
        at[o * 3 + 2] = a * p0z + b * p1z + c * p2z;
      }
  }
  const { root, next } = grow(at, tri, size);
  return { size, at, tri, root, next, runs: runsOf(at), mesh, frames: new Map() };
}

/** Pads the islands by MARGIN texels, a ring at a time from the ring before; where two meet, a texel
 *  takes the first of its neighbours that is filled: left, right, above, below. */
function grow(at: Float32Array, tri: Int32Array, size: number): Pick<Surface, 'root' | 'next'> {
  const root = new Int32Array(tri.length);
  for (let o = 0; o < root.length; o++) root[o] = o;
  const next = new Int32Array(tri.length).fill(-1);
  const source = (o: number): number => {
    const x = o % size;
    if (x > 0 && tri[o - 1] !== -1) return o - 1;
    if (x < size - 1 && tri[o + 1] !== -1) return o + 1;
    if (o >= size && tri[o - size] !== -1) return o - size;
    return o + size < tri.length && tri[o + size] !== -1 ? o + size : -1;
  };
  let front: number[] = [];
  for (let o = 0; o < tri.length; o++) if (tri[o] === -1 && source(o) >= 0) front.push(o);
  const queued = new Uint8Array(tri.length);
  for (let pass = 0; pass < MARGIN && front.length > 0; pass++) {
    // Every source is read before any texel of this ring is filled.
    const from = front.map(source);
    for (let k = 0; k < front.length; k++) {
      const o = front[k] ?? 0;
      const r = root[from[k] ?? o] ?? o;
      tri[o] = tri[r] ?? -1;
      at[o * 3] = at[r * 3] ?? 0;
      at[o * 3 + 1] = at[r * 3 + 1] ?? 0;
      at[o * 3 + 2] = at[r * 3 + 2] ?? 0;
      root[o] = r;
      next[o] = next[r] ?? -1;
      next[r] = o;
    }
    const ring: number[] = [];
    const queue = (o: number): void => {
      if (tri[o] !== -1 || queued[o] === 1) return;
      queued[o] = 1;
      ring.push(o);
    };
    for (const o of front) {
      const x = o % size;
      if (x > 0) queue(o - 1);
      if (x < size - 1) queue(o + 1);
      queue(o - size);
      queue(o + size);
    }
    front = ring;
  }
  return { root, next };
}

function runsOf(at: Float32Array): Float32Array {
  const runs = new Float32Array(Math.ceil(at.length / 3 / RUN) * 6);
  for (let r = 0; r < runs.length / 6; r++)
    for (let k = 0; k < 3; k++) {
      let [lo, hi] = [FAR, -FAR];
      for (let i = r * RUN * 3 + k; i < (r + 1) * RUN * 3 && i < at.length; i += 3) {
        const c = at[i] ?? 0;
        if (c < lo) lo = c;
        if (c > hi) hi = c;
      }
      runs[r * 6 + k] = lo;
      runs[r * 6 + 3 + k] = hi;
    }
  return runs;
}

export const point = (s: Surface, o: number): Vec3 => [
  s.at[o * 3] ?? 0,
  s.at[o * 3 + 1] ?? 0,
  s.at[o * 3 + 2] ?? 0,
];

/** The map's axes on the animal at one texel: unit vectors along the image's right and, square to it
 *  as a renderer builds the frame of a normal map, its up. (A chart may lie askew: along its own
 *  two axes one slope would count twice.) */
export function frameOf(s: Surface, o: number): Frame {
  const t = s.tri[o] ?? 0;
  const known = s.frames.get(t);
  if (known) return known;
  const frame = triangleFrame(s.mesh, t * 3);
  s.frames.set(t, frame);
  return frame;
}

function triangleFrame({ positions: P, uvs, indices: T }: Mesh, t: number): Frame {
  const [a, b, c] = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0];
  const du = (i: number, k: number) => (uvs[i * 2 + k] ?? 0) - (uvs[a * 2 + k] ?? 0);
  const [u1, v1, u2, v2] = [du(b, 0), du(b, 1), du(c, 0), du(c, 1)];
  const flip = u1 * v2 - u2 * v1 < 0 ? -1 : 1;
  const edge = (i: number, k: number) => (P[i * 3 + k] ?? 0) - (P[a * 3 + k] ?? 0);
  const axis = (p: number, q: number): Vec3 =>
    unit([0, 1, 2].map((k) => flip * (p * edge(b, k) + q * edge(c, k))));
  const [right, askew] = [axis(v2, -v1), axis(u2, -u1)];
  const along = right[0] * askew[0] + right[1] * askew[1] + right[2] * askew[2];
  return [right, unit(askew.map((c, k) => c - along * (right[k] ?? 0)))];
}

const unit = (v: readonly number[]): Vec3 => {
  const [x = 0, y = 0, z = 0] = v;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};
