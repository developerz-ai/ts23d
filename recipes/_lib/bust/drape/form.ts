// The form a bust's clothes hang on, as a smooth chart: every point of the dressed torso by an
// angle round the body and a way down it (0 the neck's root, 1 the socle). It is the body where the
// body shows its shape (the neck's root, the shoulders, the chest) and a carver's cut where a bust
// ends: past the shoulders and below the chest the outline runs in one curve down to the socle, so
// there are no sawn arms and no flat chest cut to hide. Rays from the middle of the chest find it,
// the outermost surface first, and hollows cloth would bridge are bridged.
//
// Garments are drawn ON the chart (cloth.ts, trim.ts): an edge is a curve in two numbers, so a
// neckline, a hem or a braid is as clean as that curve at every LOD, never a mesh cell's staircase.

import { dmath, type Field } from '@developerz.ai/ts23d';
import { add, cross, lerp, mul, norm, sub, type V } from '../kit.ts';
import { column, level } from './level.ts';

export interface FormSpec {
  /** The body (≤ 0 inside); where it has no surface the carver's cut stands alone. */
  readonly body: Field;
  /** Where the rays start: inside the chest, on the neck's axis. */
  readonly centre: V;
  /** The neck's root: the chart starts where the surface passes under this plane (> 0 above it). */
  readonly neck: (p: V) => number;
  /** Half the width across the shoulders, and the height at which they are widest. */
  readonly halfWidth: number;
  readonly shoulderZ: number;
  /** How far the chest and the back reach from `centre`'s axis at that height. */
  readonly front: number;
  readonly back: number;
  /** The socle: the height the bust ends at and the radius it narrows to. */
  readonly base: { readonly z: number; readonly r: number };
}

export interface Form {
  /** The surface at angle `a` (radians, 0 = front, + toward the left) and way down `t` (0 … 1).
   *  Above the neck's root (t < 0) it goes straight up, opening a little: where a collar stands. */
  readonly at: (a: number, t: number) => V;
  readonly normal: (a: number, t: number) => V;
  /** `at` pushed `off` metres out along the normal. */
  readonly off: (a: number, t: number, off: number) => V;
  /** The chart's coordinates of the surface point on the ray to `p`, and how far `p` is outside.
   *  The torso alone: `t` stays in 0 … 1, and a point up the neck is found at its root. */
  readonly locate: (p: V) => { readonly a: number; readonly t: number; readonly out: number };
  /** The upright line the form stands round (x, y). */
  readonly axis: readonly [number, number];
  /** Metres from the neck's root to the socle at `a`. */
  readonly length: (a: number) => number;
  /** The form as a solid (≤ 0 inside), for hair to fall round. */
  readonly field: Field;
}

/** Table size: angles round, steps down the raw rays, steps down the finished chart. */
const NA = 144;
const NR = 96;
const NT = 80;
/** The angle's steps follow the outline of a torso, twice as wide as deep, not a circle. */
const FLAT = 1.7;
const TAU = 2 * Math.PI;
/** How far down the form, and up the neck, the turn between them is rounded. */
const ROOT = 0.07;
/** How softly the body runs into the carver's cut, metres. */
const BLEND = 0.03;

const bearing = (a: number): number => dmath.atan2(dmath.sin(a) * FLAT, dmath.cos(a));
const unbearing = (b: number): number => dmath.atan2(dmath.sin(b) / FLAT, dmath.cos(b));
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** The carver's cut: how far out it lets a ray in direction `d` go. */
function cutAlong(o: FormSpec, d: V): number {
  const inside = (r: number): boolean => {
    const z = o.centre[2] + d[2] * r;
    if (z < o.base.z) return false;
    const h = clamp((z - o.base.z) / (o.shoulderZ - o.base.z), 0, 1);
    // Leaves the socle at a slant and stands upright at the shoulders.
    const g = dmath.pow(1 - dmath.pow(1 - h, 1.75), 0.92);
    const x = d[0] * r;
    const reach = x > 0 ? o.front : o.back;
    const ex = Math.abs(x) / (o.base.r + (reach - o.base.r) * g);
    const ey = Math.abs(d[1] * r) / (o.base.r + (o.halfWidth - o.base.r) * g);
    // (One of them past 1, or neither past 0.7: the sum is, or is not, without raising them.)
    const most = Math.max(ex, ey);
    if (most >= 1 || most <= 0.7) return most < 1;
    return dmath.pow(ex, 2.3) + dmath.pow(ey, 2.3) < 1;
  };
  let lo = 0;
  let hi = 0.6;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The body's outermost surface along a ray, looking inward from `far`; `far` when it is inside. */
function bodyAlong(o: FormSpec, d: V, far: number): number {
  const at = (r: number): number => o.body(add(o.centre, mul(d, r)));
  let hi = far;
  if (at(hi) < 0) return Number.POSITIVE_INFINITY;
  let lo = hi - 0.004;
  while (lo > 0 && at(lo) >= 0) {
    hi = lo;
    lo -= 0.004;
  }
  if (lo <= 0) return Number.POSITIVE_INFINITY;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Catmull–Rom weights at `f` between the middle two of four points, into `w`. */
function weights(w: Float64Array, f: number): void {
  w[0] = f * (-0.5 + f * (1 - 0.5 * f));
  w[1] = 1 + f * f * (-2.5 + 1.5 * f);
  w[2] = f * (0.5 + f * (2 - 1.5 * f));
  w[3] = f * f * (-0.5 + 0.5 * f);
}

const ray = (a: number, elev: number): V => {
  const b = bearing(a);
  return [dmath.cos(elev) * dmath.cos(b), dmath.cos(elev) * dmath.sin(b), dmath.sin(elev)];
};

export function drapeForm(o: FormSpec): Form {
  // Elevations: from the socle's rim up to where the ray leaves under the neck's root.
  const low = new Float64Array(NA);
  const high = new Float64Array(NA);
  let R = new Float64Array(NA * NR);
  const surfaceAt = (a: number, elev: number): number => {
    const d = ray(a, elev);
    const cut = cutAlong(o, d);
    // (Looked for as far past the cut as the two blend, or the fillet between them starts with a
    // step; and from under the neck's plane: past it a steep ray would find the jaw.)
    let far = cut + BLEND;
    while (far > 0.02 && o.neck(add(o.centre, mul(d, far))) > 0) far -= 0.004;
    const body = bodyAlong(o, d, far);
    return Number.isFinite(body) ? smin(body, cut, BLEND) : cut;
  };
  for (let i = 0; i < NA; i++) {
    const a = (i / NA) * TAU;
    low[i] = dmath.atan2(o.base.z - o.centre[2], o.base.r);
    let lo = 0.2;
    let hi = 1.5;
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) / 2;
      const p = add(o.centre, mul(ray(a, mid), surfaceAt(a, mid)));
      if (o.neck(p) < -0.004) lo = mid;
      else hi = mid;
    }
    high[i] = lo;
  }
  const elevOf = (i: number, j: number): number =>
    (high[i] ?? 0) + ((low[i] ?? 0) - (high[i] ?? 0)) * (j / (NR - 1));
  for (let i = 0; i < NA; i++)
    for (let j = 0; j < NR; j++) R[i * NR + j] = surfaceAt((i / NA) * TAU, elevOf(i, j));
  // Bridged: a hollow is filled to the average round it, never the other way.
  const own = R.slice();
  for (let pass = 0; pass < 40; pass++) {
    const next = R.slice();
    for (let i = 0; i < NA; i++)
      for (let j = 0; j < NR; j++) {
        const at = (di: number, dj: number): number =>
          R[((i + di + NA) % NA) * NR + clamp(j + dj, 0, NR - 1)] ?? 0;
        const mean =
          (4 * at(0, 0) +
            2 * (at(1, 0) + at(-1, 0) + at(0, 1) + at(0, -1)) +
            at(1, 1) +
            at(1, -1) +
            at(-1, 1) +
            at(-1, -1)) /
          16;
        next[i * NR + j] = Math.max(own[i * NR + j] ?? 0, mean);
      }
    R = next;
  }
  // Each angle's profile at steps of its own length, the rows levelled round the body.
  const ring = Array.from({ length: NA }, (_, i) =>
    column(
      Array.from(
        { length: NR },
        (_, j): V => add(o.centre, mul(ray((i / NA) * TAU, elevOf(i, j)), R[i * NR + j] ?? 0)),
      ),
    ),
  );
  const L = ring.map((c) => c.run[NR - 1] ?? 1);
  const P = Float64Array.from(level(ring, NT).flat(2));
  // Catmull–Rom between table points, so a grid finer than the table stays smooth. (Skin and hair ask
  // for a bust's form some million times: a column's weights are kept for the next height on it, and
  // the sums are written out.)
  const wx = new Float64Array(4);
  const rows = new Int32Array(4);
  let held = Number.NaN;
  /** Makes `a`'s column of the table the one `along` reads. */
  const hold = (a: number): void => {
    if (a === held) return;
    held = a;
    const x = ((((a / TAU) % 1) + 1) % 1) * NA;
    const i = Math.floor(x);
    weights(wx, x - i);
    for (let m = 0; m < 4; m++) rows[m] = ((i + m - 1 + NA) % NA) * NT;
  };
  const wy = new Float64Array(4);
  const q: [number, number, number] = [0, 0, 0];
  /** The held column's point at `t`, in `q`. */
  const along = (t: number): void => {
    const y = clamp(t, 0, 1) * (NT - 1);
    const k = Math.min(NT - 2, Math.floor(y));
    weights(wy, y - k);
    let ox = 0;
    let oy = 0;
    let oz = 0;
    for (let m = 0; m < 4; m++) {
      const row = rows[m] ?? 0;
      const wm = wx[m] ?? 0;
      for (let n = 0; n < 4; n++) {
        const g = wm * (wy[n] ?? 0);
        const v = (row + clamp(k + n - 1, 0, NT - 1)) * 3;
        ox += g * (P[v] ?? 0);
        oy += g * (P[v + 1] ?? 0);
        oz += g * (P[v + 2] ?? 0);
      }
    }
    q[0] = ox;
    q[1] = oy;
    q[2] = oz;
  };
  const table = (a: number, t: number): V => {
    hold(a);
    along(t);
    return [q[0], q[1], q[2]];
  };
  const lengthAt = (a: number): number => {
    const x = ((((a / TAU) % 1) + 1) % 1) * NA;
    const i = Math.floor(x);
    return (L[i] ?? 0) + ((L[(i + 1) % NA] ?? 0) - (L[i] ?? 0)) * (x - i);
  };
  const straight = (a: number, t: number): V => {
    if (t >= 0) return table(a, t);
    const up = -t * lengthAt(a);
    const b = bearing(a);
    return add(table(a, 0), [0.22 * up * dmath.cos(b), 0.22 * up * dmath.sin(b), up]);
  };
  // (Rounded where the shoulder turns up into the neck: a collar turned that corner as a slit.)
  const rounded = ([p, m, r]: readonly [V, V, V], t: number): V => {
    const k = (t + ROOT) / (2 * ROOT);
    return lerp(lerp(p, m, k), lerp(m, r, k), k);
  };
  const at = (a: number, t: number): V =>
    Math.abs(t) >= ROOT
      ? straight(a, t)
      : rounded([straight(a, -ROOT), table(a, 0), straight(a, ROOT)], t);
  const normal = (a: number, t: number): V => {
    // (Read over two fingers' breadth: cloth standing off a hollow follows the lie of the body there,
    // not each turn of it, or its normals run together and it creases in the air.)
    const [e, d] = [0.025, 0.07];
    const [t0, t1] = [t - e, Math.min(1, t + e)];
    // (Round the body to the left × down it points in; so down × round.)
    return norm(cross(sub(at(a, t1), at(a, t0)), sub(at(a + d, t), at(a - d, t))));
  };
  const locate = (p: V): { a: number; t: number; out: number } => {
    const d = sub(p, o.centre);
    const a = unbearing(dmath.atan2(d[1], d[0]));
    const elev = (v: V): number => dmath.atan2(v[2], dmath.hypot(v[0], v[1]));
    const flat = Math.sqrt(d[0] * d[0] + d[1] * d[1]);
    let corner: readonly [V, V, V] | undefined;
    /** Whether the form's point at `t` stands at a steeper angle than `p`. (By the cross product, a
     *  tenth of two arc tangents; so near to level that it could round the other way, by those.) */
    const over = (t: number): boolean => {
      if (t >= ROOT) {
        hold(a);
        along(t);
      } else {
        corner ??= [straight(a, -ROOT), table(a, 0), straight(a, ROOT)];
        [q[0], q[1], q[2]] = rounded(corner, t);
      }
      const [x, y, z] = [q[0] - o.centre[0], q[1] - o.centre[1], q[2] - o.centre[2]];
      const run = Math.sqrt(x * x + y * y);
      const side = z * flat - d[2] * run;
      if (Math.abs(side) > 1e-9) return side > 0;
      return elev([x, y, z]) > elev(d);
    };
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (over(mid)) lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) / 2;
    return { a, t, out: dmath.norm(d) - dmath.norm(sub(at(a, t), o.centre)) };
  };
  return {
    at,
    normal,
    off: (a, t, off) => add(at(a, t), mul(normal(a, t), off)),
    locate,
    axis: [o.centre[0], o.centre[1]],
    length: lengthAt,
    field: (p) => {
      if (o.neck(p) > 0.02) return o.neck(p);
      // (The socle's plane closes it below: the rays only know the rim.)
      return Math.max(locate(p).out, o.base.z - p[2]);
    },
  };
}
