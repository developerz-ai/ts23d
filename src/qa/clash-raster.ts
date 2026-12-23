// The occupancy grid behind a hinged part's swept sector (clash-sector.ts): cells of (axial slice,
// radial ring), each a ring of angular bins, filled by rasterising the body's surface. A tree's
// crown is millions of raster points and the ground under it asks about a few of them, so the
// caller says first what it will read, and a triangle that reaches none of it is not rasterised.
// Of what was asked about, only cells that hold body get bins: a gate 100 m wide is asked about a
// million cells, a kilobyte each, and fills the few its bars pass through. Beyond FINE metres of
// reach cells and steps grow with it, so the work is bounded at any size. The grid only says where
// body may be: clash-sector.ts decides on the body itself.

import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';

const TAU = Math.PI * 2;
/** Reach up to which the grid is as fine as the sizes below, metres. */
const FINE = 30;
/** Raster step over the surface, and the target arc width of a bin at the farthest point. */
const STEP = 0.006;
const ARC = 0.005;
/** Radial ring width: a little over STEP so a surface crossing rings leaves no gaps. */
const RING = 0.01;
/** Axial slice width target; the count is capped for memory on very wide parts. */
const SLAB = 0.02;
const MAX_SLICES = 96;
const MAX_BINS = 8192;
/** Longest side rasterised in one piece, in steps: a longer triangle is halved until its pieces are
 *  shorter or reach nothing that is asked about, so a wide leaf costs what is asked of it. */
const MAX_SIDE = 400;
/** A cell that will be asked about, and holds no body so far. */
const WANTED = -1;

/** A body in the frame of its hinge: per vertex, along the axis and in the plane across it. */
export interface HingeFrame {
  readonly a: Float64Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly indices: Uint32Array;
  /** Span along the axis, and the largest radius. */
  readonly lo: number;
  readonly hi: number;
  readonly rMax: number;
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;
const apart = (p: Vec3, q: Vec3): number => dmath.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
const middle = (p: Vec3, q: Vec3): Vec3 => [
  (p[0] + q[0]) / 2,
  (p[1] + q[1]) / 2,
  (p[2] + q[2]) / 2,
];

/** How far the span of three values stays from zero. */
const fromZero = (a: number, b: number, c: number): number =>
  Math.max(0, Math.min(a, b, c), -Math.max(a, b, c));

export class SweepGrid {
  /** Bin width, radians, and bins a turn. */
  readonly width: number;
  readonly bins: number;
  readonly rings: number;
  /** Ring width, and raster step, metres: past a slice's depth it would step over small panels. */
  readonly ring: number;
  readonly stride: number;
  private readonly slices: number;
  private readonly body: HingeFrame;
  private readonly span: number;
  /** Per cell (slice · rings + ring): 0, WANTED, or 1 + its place among those that hold body. */
  private readonly place: Int32Array;
  private wanted = false;
  private filled = 0;
  /** Runs of bins wanted in some cell: +1 where one starts, −1 past its end. */
  private readonly runs: Int32Array;
  /** A bitset of bins per cell that holds body, with room to grow; null until rasterised. */
  private bits: Uint32Array | null = null;

  constructor(body: HingeFrame) {
    this.body = body;
    this.span = Math.max(body.hi - body.lo, 1e-6);
    this.slices = Math.max(1, Math.min(MAX_SLICES, Math.ceil(this.span / SLAB)));
    const coarse = Math.max(1, body.rMax / FINE, this.span / FINE);
    this.ring = RING * coarse;
    this.stride = Math.min(STEP * coarse, this.slices > 1 ? this.span / this.slices : Infinity);
    this.rings = Math.floor(body.rMax / this.ring) + 1;
    this.bins = Math.ceil(Math.min(MAX_BINS, Math.max(64, (TAU * body.rMax) / ARC)) / 32) * 32;
    this.width = TAU / this.bins;
    this.place = new Int32Array(this.slices * this.rings);
    this.runs = new Int32Array(this.bins + 1);
  }

  /** The slice holding axial position `a`. */
  slice(a: number): number {
    return Math.max(
      0,
      Math.min(this.slices - 1, Math.floor(((a - this.body.lo) / this.span) * this.slices)),
    );
  }

  /** Says that this `any` will be asked. All of them before the first one is. */
  want(slice: number, ring: number, j0: number, j1: number): void {
    if (ring < 0 || ring >= this.rings) return;
    const key = slice * this.rings + ring;
    this.place[key] = WANTED;
    this.wanted = true;
    const from = mod(j0, this.bins);
    const to = mod(j1, this.bins);
    this.step(from, 1);
    this.step(to + 1, -1);
    // The run passes bin 0: it is the turn's end and its start.
    if (from > to) this.step(0, 1);
  }

  private step(bin: number, by: number): void {
    this.runs[bin] = (this.runs[bin] ?? 0) + by;
  }

  /** Raster steps along a side. */
  private steps(l: number): number {
    return Math.max(1, Math.ceil(l / this.stride));
  }

  /** Bytes the bins take. */
  get held(): number {
    return this.bits?.byteLength ?? 0;
  }

  /** Any body in cell (slice, ring) over the cyclic run of bins [j0, j1] (unwrapped indices,
   *  j1 − j0 < bins): one at least that `passes`, when given, asked from j0 on. */
  any(
    slice: number,
    ring: number,
    j0: number,
    j1: number,
    passes?: (j: number) => boolean,
  ): boolean {
    const bits = this.bits ?? this.fill();
    const place = ring >= 0 && ring < this.rings ? (this.place[slice * this.rings + ring] ?? 0) : 0;
    if (place <= 0) return false;
    const base = ((place - 1) * this.bins) / 32;
    let j = j0;
    while (j <= j1) {
      const k = mod(j, this.bins);
      const first = k & 31;
      const last = Math.min(31, first + (j1 - j));
      const width = last - first + 1;
      const mask = width === 32 ? 0xffffffff : ((1 << width) - 1) << first;
      let held = (bits[base + (k >>> 5)] ?? 0) & mask;
      if (held !== 0 && !passes) return true;
      // Lowest set bit first.
      for (; passes && held !== 0; held &= held - 1)
        if (passes(j + 31 - Math.clz32(held & -held) - first)) return true;
      j += width;
    }
    return false;
  }

  /** Rasterises every triangle that reaches a wanted cell (edges and interior) at ≤ STEP. */
  private fill(): Uint32Array {
    this.bits = new Uint32Array(this.bins);
    if (!this.wanted) return this.bits;
    const { a, x, y, indices } = this.body;
    const cells = this.cellFinder();
    const angles = this.angleFinder();
    const piece = (p: Vec3, q: Vec3, r: Vec3): void => {
      if (!cells(p, q, r) || !angles(p, q, r)) return;
      // The corner opposite the longest side first.
      const [l0, l1, l2] = [apart(q, r), apart(r, p), apart(p, q)];
      const [o, b, c] = l0 >= l1 && l0 >= l2 ? [p, q, r] : l1 >= l2 ? [q, r, p] : [r, p, q];
      if (Math.max(l0, l1, l2) <= MAX_SIDE * this.stride) this.triangle(o, b, c);
      else {
        const m = middle(b, c);
        piece(o, b, m);
        piece(o, m, c);
      }
    };
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const i = indices[t] ?? 0;
      const j = indices[t + 1] ?? 0;
      const k = indices[t + 2] ?? 0;
      const p: Vec3 = [a[i] ?? 0, x[i] ?? 0, y[i] ?? 0];
      const q: Vec3 = [a[j] ?? 0, x[j] ?? 0, y[j] ?? 0];
      const r: Vec3 = [a[k] ?? 0, x[k] ?? 0, y[k] ?? 0];
      piece(p, q, r);
    }
    return this.bits;
  }

  /** Does a triangle's box come near any wanted cell? One cell to spare on every side. */
  private cellFinder(): (p: Vec3, q: Vec3, r: Vec3) => boolean {
    // Wanted cells in the rectangle of slices and rings before each corner (summed area).
    const row = this.rings + 1;
    const sum = new Int32Array((this.slices + 1) * row);
    for (let s = 1; s <= this.slices; s++)
      for (let r = 1; r <= this.rings; r++)
        sum[s * row + r] =
          (this.place[(s - 1) * this.rings + r - 1] ? 1 : 0) +
          (sum[(s - 1) * row + r] ?? 0) +
          (sum[s * row + r - 1] ?? 0) -
          (sum[(s - 1) * row + r - 1] ?? 0);
    const at = (s: number, c: number): number => sum[s * row + c] ?? 0;
    const ringAt = (r: number): number => Math.floor(r / this.ring);
    return (p, q, r) => {
      const s0 = Math.max(0, this.slice(Math.min(p[0], q[0], r[0])) - 1);
      const s1 = Math.min(this.slices, this.slice(Math.max(p[0], q[0], r[0])) + 2);
      const near = dmath.hypot(fromZero(p[1], q[1], r[1]), fromZero(p[2], q[2], r[2]));
      const far = Math.max(
        dmath.hypot(p[1], p[2]),
        dmath.hypot(q[1], q[2]),
        dmath.hypot(r[1], r[2]),
      );
      const c0 = Math.min(this.rings, Math.max(0, ringAt(near) - 1));
      const c1 = Math.min(this.rings, ringAt(far) + 2);
      return at(s1, c1) - at(s0, c1) - at(s1, c0) + at(s0, c0) > 0;
    };
  }

  /** Does the arc a triangle spans round the axis come near any wanted bin? */
  private angleFinder(): (p: Vec3, q: Vec3, r: Vec3) => boolean {
    const before = new Int32Array(this.bins + 1);
    for (let b = 0, open = 0; b < this.bins; b++) {
      open += this.runs[b] ?? 0;
      before[b + 1] = (before[b] ?? 0) + (open > 0 ? 1 : 0);
    }
    const all = before[this.bins] ?? 0;
    /** Wanted bins under unwrapped bin j. */
    const upTo = (j: number): number =>
      Math.floor(j / this.bins) * all + (before[mod(j, this.bins)] ?? 0);
    return (p, q, r) => {
      // Round the axis itself a triangle may face every way.
      if (dmath.hypot(fromZero(p[1], q[1], r[1]), fromZero(p[2], q[2], r[2])) < this.ring)
        return true;
      // Clear of it, it spans less than half a turn: measure the others from the first corner.
      const phi = dmath.atan2(p[2], p[1]);
      const turnTo = (c: Vec3): number =>
        dmath.atan2(p[1] * c[2] - p[2] * c[1], p[1] * c[1] + p[2] * c[2]);
      const [dq, dr] = [turnTo(q), turnTo(r)];
      const j0 = Math.floor((phi + Math.min(0, dq, dr)) / this.width) - 1;
      const j1 = Math.floor((phi + Math.max(0, dq, dr)) / this.width) + 1;
      return upTo(j1 + 1) - upTo(j0) > 0;
    };
  }

  /** Marks one surface point. */
  private mark(a: number, x: number, y: number): void {
    const { lo, rMax } = this.body;
    const r = Math.min(rMax, Math.sqrt(x * x + y * y));
    const perSlice = this.slices / this.span;
    const s = Math.max(0, Math.min(this.slices - 1, Math.floor((a - lo) * perSlice)));
    const cell = s * this.rings + Math.floor(r / this.ring);
    let place = this.place[cell] ?? 0;
    if (place === 0) return;
    if (place === WANTED) {
      place = ++this.filled;
      this.place[cell] = place;
    }
    const phi = dmath.atan2(y, x);
    const b = Math.floor((phi < 0 ? phi + TAU : phi) / this.width) % this.bins;
    const word = ((place - 1) * this.bins) / 32 + (b >>> 5);
    const bits = this.roomFor(word);
    bits[word] = (bits[word] ?? 0) | (1 << (b & 31));
  }

  /** The bins, grown to hold that word. */
  private roomFor(word: number): Uint32Array {
    let bits = this.bits ?? new Uint32Array(this.bins);
    if (word >= bits.length) {
      const more = new Uint32Array(Math.max(bits.length * 2, word + this.bins / 32));
      more.set(bits);
      bits = more;
    }
    this.bits = bits;
    return bits;
  }

  /**
   * Marks points covering triangle (o, b, c), bc its longest side, within STEP: a grid along the two
   * sides that meet at o (so slivers cost their area, not their length²), plus the longest itself.
   */
  private triangle(o: Vec3, b: Vec3, c: Vec3): void {
    const kb = this.steps(apart(o, b));
    const kc = this.steps(apart(o, c));
    for (let i = 0; i <= kb; i++) {
      const sb = i / kb;
      const jMax = Math.floor(kc * (1 - sb) + 1e-9);
      for (let j = 0; j <= jMax; j++) {
        const sc = j / kc;
        const so = 1 - sb - sc;
        this.mark(
          o[0] * so + b[0] * sb + c[0] * sc,
          o[1] * so + b[1] * sb + c[1] * sc,
          o[2] * so + b[2] * sb + c[2] * sc,
        );
      }
    }
    const kl = this.steps(apart(b, c));
    for (let i = 0; i <= kl; i++) {
      const t = i / kl;
      this.mark(b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t, b[2] + (c[2] - b[2]) * t);
    }
  }
}
