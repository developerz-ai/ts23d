// Points spread over a mesh's surface, for the gates that ask "does any of this come near that":
// vertices, points along every edge, triangle centroids and, on request, face interiors. Gates and
// checks ask for the same mesh's samples many times, so each (mesh, density) is computed once and
// kept flat: a vehicle has a million of them, too many for an array each.

import { dmath, type Mesh, type Vec3 } from '../core/index.ts';

const cache = new WeakMap<Mesh, Map<string, Float64Array>>();

/**
 * The vertices that triangles use, points along every edge (catches crossing members) and each
 * triangle's centroid, xyz after xyz. An edge is cut into ⌊length ÷ step⌋ equal pieces, at most
 * `maxPerEdge`: points stand `step` to twice `step` apart, one shorter than twice `step` has only
 * its ends (0.19 m at a step of 0.1), and one longer than `maxPerEdge` steps is sampled as thinly
 * as the cap says. With `maxInterior > 0`, triangles whose longest edge exceeds
 * `step` also get a barycentric lattice at spacing `step`, at most `maxInterior` points each: a
 * rotor through the middle of a big panel touches no edge. Cost: up to `maxInterior` extra points
 * per big triangle, so only gates that need face interiors (clashes) ask for them.
 */
export function samplePoints(m: Mesh, step = 0.05, maxPerEdge = 16, maxInterior = 0): Float64Array {
  const key = `${step}:${maxPerEdge}:${maxInterior}`;
  const byMesh = cache.get(m) ?? new Map<string, Float64Array>();
  cache.set(m, byMesh);
  const hit = byMesh.get(key);
  if (hit) return hit;
  const out = sampleMesh(m, step, maxPerEdge, maxInterior);
  byMesh.set(key, out);
  return out;
}

/** `samplePoints` as vectors. */
export function surfaceSamples(m: Mesh, step = 0.05, maxPerEdge = 16, maxInterior = 0): Vec3[] {
  const p = samplePoints(m, step, maxPerEdge, maxInterior);
  return Array.from({ length: p.length / 3 }, (_, i) => [
    p[i * 3] ?? 0,
    p[i * 3 + 1] ?? 0,
    p[i * 3 + 2] ?? 0,
  ]);
}

/** Points appended to one growing array. */
class Points {
  private xyz: Float64Array;
  private n = 0;
  constructor(room: number) {
    this.xyz = new Float64Array(room);
  }
  add(x: number, y: number, z: number): void {
    if (this.n + 3 > this.xyz.length) {
      const more = new Float64Array(this.xyz.length * 2 + 3);
      more.set(this.xyz);
      this.xyz = more;
    }
    this.xyz[this.n] = x;
    this.xyz[this.n + 1] = y;
    this.xyz[this.n + 2] = z;
    this.n += 3;
  }
  done(): Float64Array {
    return this.xyz.slice(0, this.n);
  }
}

/** Lattice divisions n with (n-1)(n-2)/2 interior points ≤ cap. */
const latticeCap = (cap: number): number => Math.floor((3 + Math.sqrt(1 + 8 * cap)) / 2);

function sampleMesh(m: Mesh, step: number, maxPerEdge: number, maxInterior: number): Float64Array {
  const P = m.positions;
  const I = m.indices;
  const out = new Points(P.length + I.length * 2);
  // A vertex no triangle uses is no surface: it draws nothing, wherever it lies.
  const used = new Uint8Array(P.length / 3);
  for (const v of I) used[v] = 1;
  for (let v = 0; v < used.length; v++)
    if (used[v]) out.add(P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0);
  /** Points inside the edge from a to b; returns its length. */
  const edge = (a: number, b: number): number => {
    const x = P[a] ?? 0;
    const y = P[a + 1] ?? 0;
    const z = P[a + 2] ?? 0;
    const dx = (P[b] ?? 0) - x;
    const dy = (P[b + 1] ?? 0) - y;
    const dz = (P[b + 2] ?? 0) - z;
    const length = dmath.hypot(dx, dy, dz);
    const n = Math.min(maxPerEdge, Math.floor(length / step));
    for (let s = 1; s < n; s++) out.add(x + dx * (s / n), y + dy * (s / n), z + dz * (s / n));
    return length;
  };
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = (I[t] ?? 0) * 3;
    const b = (I[t + 1] ?? 0) * 3;
    const c = (I[t + 2] ?? 0) * 3;
    const longest = Math.max(edge(a, b), edge(b, c), edge(c, a));
    /** The centroid along one axis: a third of the way from the middle of ab to c. */
    const middle = (k: number): number => {
      const half = (P[a + k] ?? 0) + ((P[b + k] ?? 0) - (P[a + k] ?? 0)) * 0.5;
      return half + ((P[c + k] ?? 0) - half) * (1 / 3);
    };
    out.add(middle(0), middle(1), middle(2));
    if (maxInterior <= 0 || longest <= step) continue;
    const n = Math.min(Math.ceil(longest / step), latticeCap(maxInterior));
    const at = (k: number, u: number, v: number): number => {
      const o = P[a + k] ?? 0;
      return o + ((P[b + k] ?? 0) - o) * u + ((P[c + k] ?? 0) - o) * v;
    };
    for (let i = 1; i < n - 1; i++)
      for (let j = 1; i + j < n; j++)
        out.add(at(0, i / n, j / n), at(1, i / n, j / n), at(2, i / n, j / n));
  }
  return out.done();
}
