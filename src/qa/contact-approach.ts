// Distances from one shell to a run of points that follow each other over another's surface, the
// samples of its triangles. The skin within reach of the next dozen is a handful of triangles, or
// none: it is looked up once for all of them. And a point whose nearest skin is far leaves a ball
// round it with no surface in it: the next points in that ball are farther than `reach` too, and
// on the same side, without asking.

import type { Shell } from './connections-shells.ts';
import { nearestOf } from './contact-bvh.ts';
import { type Probe, probeOf } from './contact-probe.ts';
import type { Samples } from './contact-samples.ts';

/** How far past `reach` a query looks once the surface has fallen behind, times `reach`. */
const LOOK = 4;
/** Rounding room of the skips, metres. */
const HAIR = 1e-9;
/** Samples looked up together, and the most triangles worth trying one by one for each; more are
 *  left to the tree. */
const RUN = 16;
const FEW = 24;

export class Approach {
  private readonly probe: Probe;
  private readonly reach: number;
  /** Inside a closed surface or not is one answer all over an empty ball; an open one's rays may
   *  slip out through its hole from one point and not from the next. */
  private readonly closed: boolean;
  private readonly solid: boolean;
  /** The last ball asked about, how far its surface-free part goes, and which side it is on. */
  private bx = Infinity;
  private by = Infinity;
  private bz = Infinity;
  private free = 0;
  private side: boolean | null = null;
  /** The triangles `ahead` looked up: this walk's own, for two may take turns. */
  private readonly nearby = new Float32Array(FEW * 9);
  /** How many triangles of `nearby` hold all the skin within reach of the coming points; −1 when
   *  the tree must be asked. */
  private few = -1;
  /** The last point. */
  private x = 0;
  private y = 0;
  private z = 0;

  constructor(s: Shell, reach: number, probe: Probe = probeOf(s)) {
    this.probe = probe;
    this.reach = reach;
    this.closed = s.closed;
    this.solid = s.solid;
  }

  /** Looks up the skin round the samples from `i` on that lie together, a run on one triangle.
   *  Returns the first sample after them. */
  ahead(S: Samples, i: number): number {
    let end = i + 1;
    while (end < S.count && end < i + RUN && S.of[end] === S.of[i]) end++;
    this.few = -1;
    if (end - i < 4) return end;
    // The ball round the run: its first and last sample are not always its ends, so measure all.
    const last = (end - 1) * 3;
    const x = ((S.p[i * 3] ?? 0) + (S.p[last] ?? 0)) / 2;
    const y = ((S.p[i * 3 + 1] ?? 0) + (S.p[last + 1] ?? 0)) / 2;
    const z = ((S.p[i * 3 + 2] ?? 0) + (S.p[last + 2] ?? 0)) / 2;
    let far = 0;
    for (let k = i * 3; k <= last; k += 3) {
      const dx = (S.p[k] ?? 0) - x;
      const dy = (S.p[k + 1] ?? 0) - y;
      const dz = (S.p[k + 2] ?? 0) - z;
      far = Math.max(far, dx * dx + dy * dy + dz * dz);
    }
    const all = Math.sqrt(far) + this.reach + 2 * HAIR;
    if (this.from(x, y, z) + all < this.free) return end;
    this.few = this.probe.bvh.collect(x, y, z, all, this.nearby);
    if (this.few === 0) this.ball(x, y, z, all);
    return end;
  }

  /** Distance from the point to the surface if within `reach`, else Infinity. */
  dist(x: number, y: number, z: number): number {
    this.x = x;
    this.y = y;
    this.z = z;
    const { reach } = this;
    const moved = this.from(x, y, z);
    if (moved + reach + HAIR < this.free) return Infinity;
    if (this.few >= 0) {
      const d = nearestOf(this.nearby, this.few, x, y, z);
      this.ball(x, y, z, Math.min(d, reach));
      return d <= reach ? d : Infinity;
    }
    const look = this.free >= reach && moved < 2 * reach ? LOOK * reach : reach;
    const d = this.probe.distAt(x, y, z, look);
    this.ball(x, y, z, Math.min(d, look));
    return d <= reach ? d : Infinity;
  }

  /** The point last passed to `dist`, farther than 0 from the surface, lies inside the shell
   *  (never for an open sheet). */
  inside(): boolean {
    if (!this.solid) return false;
    if (!this.closed) return this.probe.insideAt(this.x, this.y, this.z);
    this.side ??= this.probe.insideAt(this.x, this.y, this.z);
    return this.side;
  }

  /** No surface within `free` of the point. When its centre lies in the last empty ball, nothing
   *  parts the two: it is on the same side. */
  private ball(x: number, y: number, z: number, free: number): void {
    if (this.from(x, y, z) + HAIR >= this.free) this.side = null;
    this.bx = x;
    this.by = y;
    this.bz = z;
    this.free = free;
  }

  /** How far the point is from the centre of the last ball. */
  private from(x: number, y: number, z: number): number {
    const dx = x - this.bx;
    const dy = y - this.by;
    const dz = z - this.bz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}
