// The tailor's bench for a bust's outfit: pieces of cloth and trim on one form (form.ts), each on
// its strip at true scale, plus what an outfit is drawn with: smooth curves through a few chart
// points, folds laid along them, and dye that knows where cloth is worn (paler on a fold's ridge
// and a hem, darker in a valley, dusty on what faces up, soiled at the foot of the bust).

import { dmath, type Mesh, merge, type Rng, type StripId, valueNoise } from '@developerz.ai/ts23d';
import { type Fold, foldField } from '../cloth-folds.ts';
import { onCloth } from '../cloth-tone.ts';
import { lerp, mul, type V } from '../kit.ts';
import type { ClothPoint } from './cloth.ts';
import type { Form } from './form.ts';

export type Chart = readonly [number, number];

/** One finished piece: its mesh and the strip it is cut from. */
export interface Piece {
  readonly mesh: Mesh;
  readonly strip: StripId;
}

export interface Tailor {
  readonly form: Form;
  readonly lod: number;
  /** Head scale: metres written for a human times this. */
  readonly s: number;
  readonly rng: Rng;
  pick<T>(byLod: readonly [T, T, T]): T;
  /** Told of every fold line as it is drawn (a line just off the form, its half-width). */
  readonly note?: (line: readonly V[], width: number) => void;
}

export interface Outfit {
  /** How far down the form bare skin can be seen, by signed angle (−π … π): below it the skin is
   *  not built. */
  readonly shows: (a: number) => number;
  readonly pieces: (t: Tailor) => Piece[];
  /** How much narrower each side the body is built, for what it wears on the shoulders, metres. */
  readonly inset?: number;
}

/** Skin left under an outfit's edge, metres. */
export const UNDER = 0.012;

/** Metres down the form from `t` to where the skin is cut off under the outfit. `a` is signed (0 the
 *  front, −π … π), as `Form.locate` gives it: an outfit reads its slit and its points by it. */
export const toSkinEdge = (o: Pick<Outfit, 'shows'>, form: Form, a: number, t: number): number =>
  (o.shows(a) - t) * form.length(a) + UNDER;

/** The pieces as one mesh, each on its own strip. */
export function sewn(pieces: readonly Piece[]): Mesh {
  return merge(pieces.map((p) => onCloth(p.mesh, p.strip)));
}

export const deg = (d: number): number => (d * Math.PI) / 180;
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** 0 below `lo`, 1 above `hi`, eased between. */
export const ramp = (v: number, lo: number, hi: number): number => {
  const k = clamp01((v - lo) / (hi - lo));
  return k * k * (3 - 2 * k);
};
/** A swell over 0 … 1, nothing at both ends; `full` under 1 makes it fuller. */
export const swell = (x: number, full = 1): number =>
  dmath.pow(Math.max(0, dmath.sin(Math.PI * clamp01(x))), full);
/** `a` brought into −π … π (0 = the front). */
export const wrap = (a: number): number => {
  const r = (a + Math.PI) % (2 * Math.PI);
  return (r < 0 ? r + 2 * Math.PI : r) - Math.PI;
};
/** 1 at angle `at`, falling to 0 `half` radians either side. */
export const near = (a: number, at: number, half: number): number =>
  1 - ramp(Math.abs(wrap(a - at)), 0, half);

/** A smooth curve through chart points (angles may run past ±π: they are not wrapped). */
export function through(pts: readonly Chart[]): (u: number) => Chart {
  const last = pts.length - 1;
  const at = (i: number): Chart => pts[Math.min(last, Math.max(0, i))] ?? [0, 0];
  return (u) => {
    const x = clamp01(u) * last;
    const i = Math.min(last - 1, Math.floor(x));
    const f = x - i;
    const mix = (k: 0 | 1): number => {
      const [p0, p1, p2, p3] = [at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k]];
      const [m1, m2] = [(p2 - p0) / 2, (p3 - p1) / 2];
      const f2 = f * f;
      const f3 = f2 * f;
      return (
        p1 * (2 * f3 - 3 * f2 + 1) +
        m1 * (f3 - 2 * f2 + f) +
        p2 * (3 * f2 - 2 * f3) +
        m2 * (f3 - f2)
      );
    };
    return [mix(0), mix(1)];
  };
}

export interface FoldLine {
  readonly path: readonly Chart[];
  /** Half-width and height (+ ridge, − valley), metres. */
  readonly width: number;
  readonly amp: number;
  readonly fade?: readonly [number, number];
  readonly widen?: number;
}

/** The lines and their mirror images across the front. */
export const mirrored = (lines: readonly FoldLine[]): FoldLine[] =>
  lines.flatMap((l) => [l, { ...l, path: l.path.map(([a, t]): Chart => [-a, t]) }]);

/** A fold line written in degrees and millimetres on a human's bust; its path is a flat list of
 *  angle, t pairs. */
export const fold = (
  s: number,
  path: readonly number[],
  width: number,
  amp: number,
  fade?: readonly [number, number],
): FoldLine => ({
  path: Array.from(
    { length: path.length / 2 },
    (_, i): Chart => [deg(path[2 * i] ?? 0), path[2 * i + 1] ?? 0],
  ),
  width: width * 1e-3 * s,
  amp: amp * 1e-3 * s,
  ...(fade ? { fade } : {}),
});

/** How far a garment sinks from afar under one that covers it, metres on a head of scale 1. */
const SUNK = 0.009;

/** The `lift` of a garment that another covers where `cover` is 1. At LOD2 it sinks there: coarse cloth
 *  cuts the corners of a shoulder, and the garment under it came through in flecks (D1420). */
export const beneath = (t: Tailor, lift: number, cover: (a: number, v: number) => number) =>
  t.lod < 2 ? lift : (a: number, v: number): number => lift - SUNK * t.s * clamp01(cover(a, v));

/** Reliefs added together. */
export const both =
  (...fs: readonly ((a: number, t: number, p: V) => number)[]) =>
  (a: number, t: number, p: V): number =>
    fs.reduce((h, f) => h + f(a, t, p), 0);

/** A relief laid flat above `edge(a)` and let in below it over `over`: a trim is sewn on flat
 *  cloth, and a cord run across live folds comes out lumpy. */
export const calm =
  (relief: (a: number, t: number, p: V) => number, edge: (a: number) => number, over = 0.1) =>
  (a: number, t: number, p: V): number => {
    const k = ramp(t, edge(a), edge(a) + over);
    return k > 0 ? k * relief(a, t, p) : 0;
  };

/** The steepest a fold is let stand: its height over its half-width. (Past this its valley closes to
 *  a slit, and a row of them reads as pillows.) */
const STEEP = 0.36;

/** Relief from folds drawn on the chart. Toward the socle the form narrows and brings them together:
 *  they narrow and flatten with it, so that they stay folds and never pile up. */
export function folded(
  t: Pick<Tailor, 'form' | 'note'>,
  lines: readonly FoldLine[],
): (a: number, t: number, p: V) => number {
  const { form } = t;
  const girth = (p: V): number => dmath.hypot(p[0] - form.axis[0], p[1] - form.axis[1]);
  const folds = lines.map((l): Fold => {
    const curve = through(l.path);
    const n = Math.max(5, l.path.length * 4);
    const path = Array.from({ length: n }, (_, i) => form.at(...curve(i / (n - 1))));
    t.note?.(
      path.map((_, i) => form.off(...curve(i / (n - 1)), 0.012)),
      l.width,
    );
    const [first, last] = [path[0], path[n - 1]];
    const close = first && last ? Math.min(1, girth(last) / Math.max(1e-6, girth(first))) : 1;
    return {
      path,
      width: l.width,
      amp: Math.sign(l.amp) * Math.min(Math.abs(l.amp), STEEP * l.width),
      ...(l.fade ? { fade: l.fade } : {}),
      widen: l.widen ?? Math.max(0.5, close),
    };
  });
  const f = foldField(folds);
  return (a, _t, p) => f.h(p) * Math.min(1, girth(p) / (0.8 * girth(form.at(a, 0.45))));
}

export interface Dye {
  readonly color: V;
  /** Dust on what faces up, 0 … 1. */
  readonly dust?: number;
  /** Rubbed pale along its free edges, 0 … 1. */
  readonly edge?: number;
  /** Soil toward the foot of the bust, 0 … 1. */
  readonly soil?: number;
  /** Splashes of dried mud, thickest toward the foot of the bust, 0 … 1. */
  readonly mud?: number;
  /** Sweat and skin grease along the neckline, 0 … 1. */
  readonly sweat?: number;
  /** Smudges of soot over the breast, from a fire stood at, 0 … 1. */
  readonly soot?: number;
  /** Bleached by the sun where it faces up, 0 … 1. */
  readonly sun?: number;
  /** The relief (metres) at which a ridge is at its palest and a valley at its darkest. */
  readonly relief?: number;
}

const DUST: V = [0.5, 0.45, 0.37];
/** Damp earth: darker than any dye it lands on (paler than the cloth, it read as flaking paint). */
const MUD: V = [0.075, 0.052, 0.033];

const SOOT: V = [0.018, 0.017, 0.017];

/** The colour of a cloth of this dye at a point of it. */
export function dyed(t: Tailor, name: string, d: Dye): (q: ClothPoint) => V {
  const blot = valueNoise(t.rng.fork(name), { scale: 0.05 * t.s, octaves: 3 });
  const splash = valueNoise(t.rng.fork(`${name}/mud`), { scale: 0.028 * t.s, octaves: 3 });
  const smoke = valueNoise(t.rng.fork(`${name}/soot`), { scale: 0.035 * t.s, octaves: 3 });
  const full = d.relief ?? 0.004;
  return (q) => {
    const h = Math.min(1, Math.max(-1, q.h / full));
    let k = 1 + (h > 0 ? 0.16 : 0.42) * h + 0.1 * blot(q.p);
    // (A soft dirt line just inside a hem, where the cloth doubles.)
    const e = q.edge / t.s;
    k *= 1 - 0.16 * ramp(e, 0.001, 0.005) * (1 - ramp(e, 0.005, 0.016));
    let c = mul(d.color, k);
    const grey = (c[0] + c[1] + c[2]) / 3;
    const pale: V = [grey * 1.5 + 0.04, grey * 1.45 + 0.036, grey * 1.35 + 0.03];
    c = lerp(c, pale, (d.edge ?? 0.35) * (1 - ramp(e, 0.0005, 0.0035)));
    c = lerp(c, DUST, (d.dust ?? 0.2) * ramp(q.n[2], 0.35, 0.95) * (0.65 + 0.35 * blot(q.p)));
    const dull = (c[0] + c[1] + c[2]) / 3;
    const faded: V = [
      (c[0] + dull) * 0.62 + 0.02,
      (c[1] + dull) * 0.6 + 0.018,
      (c[2] + dull) * 0.56 + 0.014,
    ];
    c = lerp(c, faded, (d.sun ?? 0) * ramp(q.n[2], 0.2, 0.85));
    // (The neckline is the top edge: a hem at the foot is as near an edge, and never sweats.)
    c = mul(c, 1 - 0.45 * (d.sweat ?? 0) * (1 - ramp(e, 0.004, 0.03)) * (1 - ramp(q.t, 0.3, 0.45)));
    c = mul(c, 1 - (d.soil ?? 0.35) * ramp(q.t, 0.72, 1));
    // Soot: on what faces the fire, in smudges as wide as a hand's edge (from afar their mean).
    const black = t.lod === 2 ? 0.4 : ramp(smoke(q.p), -0.15, 0.5);
    c = lerp(c, SOOT, 0.8 * (d.soot ?? 0) * ramp(q.n[0], 0.15, 0.7) * black);
    // Splashes: they close up at the foot, and thin out to nothing at the breast. (From afar their
    // mean: read at a few vertices, splashes are checkers.)
    const wet = ramp(q.t, 0.4, 1);
    const from = 0.55 - 0.95 * wet;
    const hit = t.lod === 2 ? 0.45 * wet : ramp(splash(q.p), from, from + 0.6);
    return lerp(c, MUD, 0.75 * (d.mud ?? 0) * wet * hit);
  };
}

/** A binding's colour: the base, handled darker and lighter in long stretches. */
export const handled =
  (c: V, by = 0.16) =>
  (u: number, across = 0): V => {
    const w = dmath.sin(u * 31 + 1.3) * dmath.sin(u * 19);
    return mul(c, 1 + by * w - 0.12 * Math.abs(across));
  };
