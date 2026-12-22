// Distance and inside queries against one shell. Distance: a BVH (long diagonal members don't
// flood a grid). Inside: the shared SolidIndex, whose ≥ 20 cm ray columns suit vehicles but put a
// 30 cm head into one column of thousands of triangles — so a small shell is indexed scaled up
// (finer columns, bounded by a column budget) and queried scaled the same way. Same answers,
// fewer triangles per ray. Built lazily, cached per shell mesh.

import type { Bounds, Mesh, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import type { Shell } from './connections-shells.ts';
import { localBvh, nearestOf, TriangleBvh } from './contact-bvh.ts';
import { insideSoup, SolidIndex } from './inside.ts';

/** Diagonal (m) the scaled copy gets: 256 columns of 20 cm. */
const TARGET = 51.2;
/** Finest real column ≈ 1 cm. */
const MAX_SCALE = 20;

/** Column entries a SolidIndex would make at scale f (three axes, 20 cm columns). */
function columnsAt(m: Mesh, f: number, cap: number): number {
  const P = m.positions;
  const c = 0.2 / f;
  let n = 0;
  const span = (o: number, k: number): number => {
    const a = P[o + k] ?? 0;
    const b = P[o + 3 + k] ?? 0;
    const d = P[o + 6 + k] ?? 0;
    return Math.floor(Math.max(a, b, d) / c) - Math.floor(Math.min(a, b, d) / c) + 1;
  };
  for (let o = 0; o < P.length && n <= cap; o += 9) {
    const [x, y, z] = [span(o, 0), span(o, 1), span(o, 2)];
    n += y * z + x * z + x * y;
  }
  return n;
}

/** The finest scale (≤ TARGET / diag) whose columns stay within a few per triangle. */
function scaleFor(m: Mesh, diag: number): number {
  if (!(diag > 0) || diag >= TARGET) return 1;
  const cap = 24 * (m.indices.length / 3) + 256;
  for (let f = Math.min(MAX_SCALE, TARGET / diag); f > 1; f /= 2)
    if (columnsAt(m, f, cap) <= cap) return f;
  return 1;
}

/** Shells this small (triangles) skip the index: brute-force rays. */
const SMALL = 96;
/** The skin beside a point whose normal is read, when it is this few triangles. */
const beside = new Float32Array(24 * 9);

export class Probe {
  private readonly shell: Shell;
  private bvhCache: TriangleBvh | null = null;
  private solidCache: { f: number; index: SolidIndex } | null = null;

  constructor(s: Shell) {
    this.shell = s;
  }

  /** The shell's triangle tree. */
  get bvh(): TriangleBvh {
    this.bvhCache ??= new TriangleBvh(this.shell.mesh.positions);
    return this.bvhCache;
  }

  private get solid(): { f: number; index: SolidIndex } {
    if (this.solidCache) return this.solidCache;
    const s = this.shell;
    const b = s.bounds;
    const f = scaleFor(
      s.mesh,
      dmath.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]),
    );
    let { positions } = s.mesh;
    if (f !== 1) {
      positions = positions.slice();
      for (let i = 0; i < positions.length; i++) positions[i] = (positions[i] ?? 0) * f;
    }
    const m: Mesh = { ...s.mesh, positions };
    this.solidCache = { f, index: new SolidIndex(m) };
    return this.solidCache;
  }

  /** This probe for many points in `box`, asked for distances up to `reach`: the same answers from
   *  only the triangles near it (`trianglesIn` aside). */
  near(box: Bounds, reach: number): Probe {
    const made = new Probe(this.shell);
    made.bvhCache = localBvh(
      this.bvh,
      box.min.map((v) => v - reach),
      box.max.map((v) => v + reach),
    );
    // A small one is asked triangle by triangle (`insideAt`): no index to share.
    if (this.shell.solid && this.shell.mesh.positions.length > SMALL * 9)
      made.solidCache = this.solid;
    return made;
  }

  /** Triangles of the shell whose boxes overlap [lo, hi]. */
  trianglesIn(lo: readonly number[], hi: readonly number[]): number[] {
    return this.bvh.within(lo, hi);
  }

  /** Distance from (x, y, z) to the surface if within r, else Infinity. */
  distAt(x: number, y: number, z: number, r: number): number {
    return this.bvh.nearest(x, y, z, r);
  }

  /** `distAt` for a point. */
  dist(p: Vec3, r: number): number {
    return this.bvh.nearest(p[0], p[1], p[2], r);
  }

  /** (x, y, z) inside the closed shell (always false for open sheets). */
  insideAt(x: number, y: number, z: number): boolean {
    const { min, max } = this.shell.bounds;
    if (
      !this.shell.solid ||
      x < min[0] ||
      y < min[1] ||
      z < min[2] ||
      x > max[0] ||
      y > max[1] ||
      z > max[2]
    )
      return false;
    const P = this.shell.mesh.positions;
    if (P.length <= SMALL * 9) return insideSoup(P, x, y, z);
    const { f, index } = this.solid;
    return index.insideAt(x * f, y * f, z * f);
  }

  /** `insideAt` for a point. */
  inside(p: Vec3): boolean {
    return this.insideAt(p[0], p[1], p[2]);
  }

  /** Outward surface normal near an outside point `away` from the surface (central differences of
   *  the distance, `h` either side). */
  normalAt(p: Vec3, h: number, away: number): Vec3 | null {
    const [px, py, pz] = p;
    // From any of the six points the surface is within away + h, so no farther than this from p.
    const few = this.bvh.collect(px, py, pz, away + 2 * h + 1e-9, beside);
    const dist = (x: number, y: number, z: number): number =>
      few < 0 ? this.distAt(x, y, z, Infinity) : nearestOf(beside, few, x, y, z);
    const x = dist(px + h, py, pz) - dist(px - h, py, pz);
    const y = dist(px, py + h, pz) - dist(px, py - h, pz);
    const z = dist(px, py, pz + h) - dist(px, py, pz - h);
    const len = dmath.hypot(x, y, z);
    return Number.isFinite(len) && len > 1e-9 ? [x / len, y / len, z / len] : null;
  }
}

const cache = new WeakMap<Mesh, Probe>();

export function probeOf(s: Shell): Probe {
  const hit = cache.get(s.mesh);
  if (hit) return hit;
  const made = new Probe(s);
  cache.set(s.mesh, made);
  return made;
}
