// Bark tubes: trunks, limbs and twigs swept along a path, mapped the way the bark strips are painted.
// `bark_oak`, `bark_pine` and `bark_birch` are painted with U across the grain and V along it, so U has
// to go ROUND a limb and V ALONG it. The library's `sweep` maps the other way (right for planks and
// pipes, whose grain follows U), and bark put through it lay a quarter turn round: fissures ran in
// rings about every trunk. `u: 'along'` asks for the sweep's way on purpose: dead wood on a plank strip.
//
// Along the grain a strip band is about 0.7 m tall and does not repeat, so V runs up and down it like
// a folding rule, and every fold falls on a ring of vertices: no face holds a fold.

import {
  add,
  cross,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  normalize,
  type StripId,
  scale,
  spanOf,
  stripRect,
  sub,
  transportFrames,
  type Vec3,
} from '@developerz.ai/ts23d';
import { STRIP_INSET } from '../terrain/strip-inset.ts';

/** Metres of bark one band shows along the grain: the 1 m the strips are painted at, less their pad. */
const BAND = 1 - 2 * STRIP_INSET;

export interface BarkTube {
  readonly path: readonly Vec3[];
  /** Radius at each path point; 0 at the last one closes the tube to a tip. The widest of the first half sets
   *  how the bark goes round, so a flare at the foot belongs in `swell`. */
  readonly radii: readonly number[];
  readonly sides: number;
  readonly strip: StripId;
  /** Vertex colour from position and outward normal: moss, height grade, lichen. */
  readonly color: (p: Vec3, n: Vec3) => Vec3;
  /** Which way the strip's U runs: `round` the limb (default: every bark strip) or `along` it. */
  readonly u?: 'round' | 'along';
  /** Radius multiplier by angle about the axis and path point: buttresses, flutes. */
  readonly swell?: (angle: number, ring: number) => number;
  /** Shift of the bark round the limb, 0..1 of the strip, so neighbours do not match. */
  readonly turn?: number;
  readonly caps?: 'start' | 'end' | 'both' | 'none';
  /** First and last ring to draw. Two parts cut from one path share the ring they meet in; each on a path
   *  of its own tilts its last ring its own way, and light shows through the slit. */
  readonly span?: readonly [number, number];
  /** Adds rings until no face is longer than the bark one band shows. */
  readonly atScale?: boolean;
}

/** `o` with rings between its own wherever two stand more than a band apart. */
function ringed(o: BarkTube): BarkTube {
  const path: Vec3[] = [];
  const radii: number[] = [];
  /** Where each new ring stands among the old ones. */
  const place: number[] = [];
  o.path.forEach((b, i) => {
    const a = o.path[i - 1] ?? b;
    const [ra, rb] = [o.radii[i - 1] ?? 0, o.radii[i] ?? 0];
    const n = i === 0 ? 1 : Math.max(1, Math.ceil(dmath.norm(sub(b, a)) / BAND - 0.1));
    for (let k = 1; k <= n; k++) {
      path.push(k === n ? b : mix(a, b, k / n));
      radii.push(k === n ? rb : ra + ((rb - ra) * k) / n);
      place.push(k === n ? i : i - 1 + k / n);
    }
  });
  const swell = o.swell;
  return {
    ...o,
    path,
    radii,
    ...(o.span ? { span: [place.indexOf(o.span[0]), place.indexOf(o.span[1])] as const } : {}),
    ...(swell
      ? {
          swell: (angle: number, ring: number): number => {
            const at = place[ring] ?? 0;
            const [low, t] = [Math.floor(at), at % 1];
            return swell(angle, low) * (1 - t) + (t > 0 ? swell(angle, low + 1) * t : 0);
          },
        }
      : {}),
  };
}

/** Where on the band a ring lies, 0..1, and which way the bark runs there. */
interface Fold {
  readonly at: number;
  readonly up: boolean;
}

/**
 * The fold `metres` further on. The band is laid back on itself at a ring, any ring: where it would run out
 * within the next face, and the way back is longer, it turns. Run on to its end each time, it left some
 * faces a sliver of bark to stretch over their whole length.
 */
function nextFold({ at, up }: Fold, metres: number): Fold {
  const step = metres / BAND;
  const [ahead, back] = up ? [1 - at, at] : [at, 1 - at];
  const on = step <= 1.2 * ahead || ahead >= back;
  const run = Math.min(step, on ? ahead : back);
  const way = on ? up : !up;
  return { at: way ? at + run : at - run, up: way };
}

export function barkTube(tube: BarkTube): Mesh {
  const o = tube.atScale ? ringed(tube) : tube;
  const rect = stripRect(o.strip);
  const span = spanOf(o.strip);
  const S = o.sides;
  const P = o.path.length;
  const [first, last] = o.span ?? [0, P - 1];
  const frames = transportFrames(o.path);
  const angle = (j: number): number => (j / S) * Math.PI * 2;
  const at = (i: number, j: number): Vec3 => {
    const f = frames[i];
    const c = o.path[i];
    if (!f || !c) return [0, 0, 0];
    const a = angle(j % S);
    const r = (o.radii[i] ?? 0) * (o.swell ? o.swell(a, i) : 1);
    return add(c, add(scale(f.n, r * dmath.cos(a)), scale(f.b, r * dmath.sin(a))));
  };
  const grid = Array.from({ length: P }, (_, i) => Array.from({ length: S }, (_, j) => at(i, j)));
  const g = (i: number, j: number): Vec3 => grid[i]?.[(j + S) % S] ?? [0, 0, 0];
  const tip = (i: number): boolean => (o.radii[i] ?? 0) <= 1e-6;
  const normalAt = (i: number, j: number): Vec3 => {
    const round = tip(i) ? sub(g(i - 1, j + 1), g(i - 1, j - 1)) : sub(g(i, j + 1), g(i, j - 1));
    const along = sub(g(Math.min(P - 1, i + 1), j), g(Math.max(0, i - 1), j));
    return normalize(cross(round, along));
  };

  // Round the limb: whole turns of the strip on a trunk thick enough to hold one, else out and back
  // (mirrored), so the bark meets itself at the back without a seam either way. Constant along the
  // limb, whatever its taper: that is what keeps the fissures straight. Taken from the whole path, whatever
  // `span` is drawn, or two parts of one trunk would lay the bark round their shared ring differently.
  const girth = 2 * Math.PI * Math.max(...o.radii.slice(0, Math.max(1, Math.ceil(P / 2))));
  const turns = Math.round(girth / span);
  const half = Math.ceil(S / 2);
  const across = (j: number): number =>
    turns >= 1
      ? (j / S) * turns
      : ((j <= half ? j / half : (S - j) / (S - half)) * girth) / 2 / span;
  const band = (f: number): number =>
    rect.v0 + (rect.v1 - rect.v0) * (STRIP_INSET + f * (1 - 2 * STRIP_INSET));
  const shift = rect.u0 + (o.turn ?? 0);

  const mb = new MeshBuilder();
  let fold: Fold = { at: 0, up: true };
  let metres = 0;
  // Counted from the path's own start, so the bark runs on from one part into the next.
  for (let i = 0; i <= last; i++) {
    if (i > 0) {
      const step = dmath.norm(sub(o.path[i] ?? [0, 0, 0], o.path[i - 1] ?? [0, 0, 0]));
      fold = nextFold(fold, step);
      metres += step;
    }
    if (i < first) continue;
    for (let j = 0; j <= S; j++) {
      const p = g(i, j);
      const n = normalAt(i, j);
      const uv =
        o.u === 'along'
          ? ([shift + metres / span, band(j <= half ? j / half : (S - j) / (S - half))] as const)
          : ([shift + across(j), band(fold.at)] as const);
      mb.vertex({ p, n, uv, color: o.color(p, n) });
    }
  }
  for (let i = first; i < last; i++)
    for (let j = 0; j < S; j++) {
      const a = (i - first) * (S + 1) + j;
      const b = a + S + 1;
      if (!tip(i)) mb.tri(a, a + 1, b + 1);
      if (!tip(i + 1)) mb.tri(a, b + 1, b);
    }
  const caps = o.caps ?? 'none';
  for (const end of [first, last]) {
    if (tip(end) || !(caps === 'both' || caps === (end === first ? 'start' : 'end'))) continue;
    const c = o.path[end] ?? [0, 0, 0];
    const n = scale(frames[end]?.t ?? [0, 0, 1], end === first ? -1 : 1);
    const uv = [shift, band(0.5)] as const;
    const hub = mb.vertex({ p: c, n, uv, color: o.color(c, n) });
    const rim = Array.from({ length: S }, (_, j) =>
      mb.vertex({
        p: g(end, j),
        n,
        uv: [shift + across(j) * 0.5, band(1)],
        color: o.color(c, n),
      }),
    );
    for (let j = 0; j < S; j++) {
      const [a = 0, b = 0] = [rim[j], rim[(j + 1) % S]];
      if (end === first) mb.tri(hub, b, a);
      else mb.tri(hub, a, b);
    }
  }
  return mappedOnto(mb.build(), o.strip);
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => add(scale(a, 1 - t), scale(b, t));
const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** What a bark averages to over its band, linear, on a row that is itself 0.93 grey (`plain`; tested). */
const BODY = {
  bark_oak: [0.1, 0.076, 0.056],
  bark_pine: [0.268, 0.087, 0.032],
} as const;

/**
 * Bark for the far LOD: flat colour. A face there is many bands long, and one band drawn out over it
 * rules the bole with stripes; rings enough to hold the scale would cost half the tree.
 */
export function farBark(
  bark: keyof typeof BODY,
  tone: (p: Vec3, n: Vec3) => Vec3,
): Pick<BarkTube, 'strip' | 'color'> {
  const body = BODY[bark];
  return {
    strip: 'plain',
    color: (p, n) => {
      const c = tone(p, n);
      return [c[0] * body[0], c[1] * body[1], c[2] * body[2]];
    },
  };
}

export interface BarkTone {
  /** Tint below `z0`, easing to `high` at `z1` (metres): the grey foot of an old pine. */
  readonly low: Vec3;
  readonly high: Vec3;
  readonly z0: number;
  readonly z1: number;
  /** Moss on the north (+Y) face of the lowest 4 m, 0..1. */
  readonly moss?: number;
  /** Pale lichen in blotches where rain lands, 0..1. */
  readonly lichen?: number;
  /** Seeded field in −1..1 over metres. */
  readonly noise: (p: Vec3) => number;
}

const MOSS: Vec3 = [0.34, 0.62, 0.12];
const LICHEN: Vec3 = [1, 1, 0.82];

/** A `color` for `barkTube`; `origin` is where the mesh's frame sits in the world. */
export function barkTone(t: BarkTone, origin: Vec3 = [0, 0, 0]): (p: Vec3, n: Vec3) => Vec3 {
  return (local, n) => {
    const p = add(local, origin);
    const patch = t.noise(p);
    let c = mix(t.low, t.high, smooth((p[2] - t.z0) / Math.max(1e-6, t.z1 - t.z0) + 0.18 * patch));
    c = scale(c, 0.93 + 0.07 * patch);
    const moss = (t.moss ?? 0) * Math.max(0, 0.25 + 0.75 * n[1]) * smooth(1 - p[2] / 4);
    c = mix(c, MOSS, moss * (0.6 + 0.4 * patch));
    const lichen = (t.lichen ?? 0) * smooth(2.4 * patch - 0.4) * (0.35 + 0.65 * Math.max(0, n[2]));
    return mix(c, LICHEN, Math.min(0.8, p[2] > 1.2 ? lichen : 0));
  };
}
