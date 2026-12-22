// Where the yard's trodden earth ends. One line for all three LODs, worked out at 160 points: it goes
// from foot to foot of whatever stands out there, eased where people cut a corner, swollen round each
// foot, wandering a hand inwards everywhere else. Coarser LODs read it at their own points.

import { dmath, type Mesh, type Rng, valueNoise } from '@developerz.ai/ts23d';
import { HALF_X, HALF_Y, PLINTH_OUT } from './plan.ts';

/** It runs on this far past the outermost thing it carries. */
export const HEM = 0.06;
/** … and up to this much further in front, where people come and go. */
const FRONT = 0.12;
/** Where nothing stands it ends this far from the plinth: the hall's footprint stays the hall's. */
const SKIRT = { front: 1.4, back: 1.1, side: 1.6 } as const;
/** What is lower than this touches the ground. */
const LOW = 0.12;
const FINE = 160;
const STEP = (2 * Math.PI) / FINE;

/** From the middle of a box to its edge in direction `a`. */
const toBox = (a: number, x: number, y: number): number =>
  Math.min(x / Math.max(1e-6, Math.abs(dmath.cos(a))), y / Math.max(1e-6, Math.abs(dmath.sin(a))));
/** From the middle of the hall to the edge of its plinth. */
export const toEdge = (a: number): number => toBox(a, HALF_X + PLINTH_OUT, HALF_Y + PLINTH_OUT);

/** A vertex that touches the ground, seen from the middle of the hall. */
export interface Foot {
  readonly a: number;
  readonly r: number;
  readonly x: number;
  readonly y: number;
}

/** The vertices of `yard` that touch the ground, and points along the low edges between them. */
export const feetOf = (yard: readonly Mesh[]): Foot[] =>
  yard.flatMap((m) => {
    const out: Foot[] = [];
    const add = (x: number, y: number): void => {
      const a = (dmath.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      out.push({ a, r: dmath.hypot(x, y), x, y });
    };
    for (let t = 0; t < m.indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [p, q] = [m.indices[t + k] ?? 0, m.indices[t + ((k + 1) % 3)] ?? 0].map(
          (v) => v * 3,
        ) as [number, number];
        if ((m.positions[p + 2] ?? 0) > LOW) continue;
        const [x, y] = [m.positions[p] ?? 0, m.positions[p + 1] ?? 0];
        add(x, y);
        if ((m.positions[q + 2] ?? 0) > LOW) continue;
        const [dx, dy] = [(m.positions[q] ?? 0) - x, (m.positions[q + 1] ?? 0) - y];
        const n = Math.ceil(dmath.hypot(dx, dy) / 0.4);
        for (let e = 1; e < n; e++) add(x + (dx * e) / n, y + (dy * e) / n);
      }
    return out;
  });

/** The box round the outermost feet: the ground never makes the building bigger than that. */
function boxOf(feet: readonly Foot[]): (a: number) => number {
  const reach = (k: 'x' | 'y', way: 1 | -1): number =>
    feet.reduce((most, f) => Math.max(most, way * f[k]), 0) + HEM;
  const [front, back] = [reach('x', 1) + FRONT, reach('x', -1)];
  const [left, right] = [reach('y', 1), reach('y', -1)];
  return (a) => toBox(a, dmath.cos(a) > 0 ? front : back, dmath.sin(a) > 0 ? left : right);
}

/** Each value the mean of its neighbours `w` either way, the nearer the heavier. */
const eased = (r: readonly number[], w: number): number[] =>
  r.map((own, i) => {
    let [sum, of] = [0, 0];
    for (let k = -w; k <= w; k++) {
      const g = 1 - Math.abs(k) / (w + 1);
      sum += g * (r[(i + k + r.length) % r.length] ?? own);
      of += g;
    }
    return sum / of;
  });

/**
 * `rim` lengthened until every foot is inside it: between two points the edge is straight and nearer than
 * either, so the one that has room in the box gives way first, then both by the little they lack.
 */
function cleared(rim: number[], feet: readonly Foot[], box: (a: number) => number): number[] {
  const n = rim.length;
  const step = (2 * Math.PI) / n;
  const near = (f: Foot): readonly [number, number, number] => {
    const at = f.a / step;
    const i = Math.floor(at);
    return [i % n, (i + 1) % n, (at - i) * step];
  };
  const lack = ([i, j, u]: readonly [number, number, number], r: number): number =>
    ((dmath.sin(step - u) / (rim[i] ?? 1) + dmath.sin(u) / (rim[j] ?? 1)) * r) / dmath.sin(step);
  for (let pass = 0; pass < 4; pass++)
    for (const f of feet) {
      const spot = near(f);
      const by = lack(spot, f.r + HEM / 2);
      if (by <= 1) continue;
      for (const k of [spot[0], spot[1]]) {
        const want = (rim[k] ?? 0) * by;
        rim[k] = pass < 3 ? Math.max(rim[k] ?? 0, Math.min(want, box(k * step))) : want;
      }
    }
  return rim;
}

/** The rim at `n` points, the first straight ahead (+X), counter-clockwise. */
export function rimOf(feet: readonly Foot[], n: number, rng: Rng): number[] {
  const box = boxOf(feet);
  const own = Array.from({ length: FINE }, (_, i) => {
    const a = i * STEP;
    const x = HALF_X + PLINTH_OUT + (dmath.cos(a) > 0 ? SKIRT.front : SKIRT.back);
    // A box with its corners walked round: nobody treads out a square one.
    const [u, v] = [
      Math.abs(dmath.cos(a)) / x,
      Math.abs(dmath.sin(a)) / (HALF_Y + PLINTH_OUT + SKIRT.side),
    ];
    return Math.max(toEdge(a) + 0.35, dmath.pow(dmath.pow(u, 8) + dmath.pow(v, 8), -1 / 8));
  });
  for (const f of feet)
    for (const i of [Math.floor(f.a / STEP) % FINE, Math.ceil(f.a / STEP) % FINE])
      own[i] = Math.max(own[i] ?? 0, f.r + HEM);
  // The straight way between any two feet either side of a direction, where it lies further out.
  const walked = own.map((r, i) => {
    let line = r;
    for (let p = 1; p < FINE / 5; p++)
      for (let q = 1; q < FINE / 5; q++) {
        const [a, b] = [own[(i + FINE - p) % FINE] ?? 0, own[(i + q) % FINE] ?? 0];
        const [u, v] = [p * STEP, q * STEP];
        line = Math.max(line, (a * b * dmath.sin(u + v)) / (a * dmath.sin(u) + b * dmath.sin(v)));
      }
    return Math.min(line, box(i * STEP));
  });
  const wide = valueNoise(rng.fork('wide'), { scale: 1.5, octaves: 2 });
  const small = valueNoise(rng.fork('small'), { scale: 0.45, octaves: 2 });
  const worn = eased(eased(walked, 7), 4).map((r, i) => {
    const a = i * STEP;
    const at = [dmath.cos(a) * r, dmath.sin(a) * r, 5] as const;
    // A share of the room there is, so it wanders beside a bare wall too and never runs along it.
    const room = Math.max(0, r - toEdge(a) - 0.08);
    const share = Math.min(0.95, Math.max(0, 0.4 + 0.75 * wide(at) + 0.28 * small(at)));
    return r - Math.min(room, 1.1) * share;
  });
  // The box is no fence either: beside it the line keeps a changing distance.
  const kept = Array.from({ length: FINE }, (_, i) => {
    const a = i * STEP;
    const r = box(a);
    const at = [dmath.cos(a) * r, dmath.sin(a) * r, 9] as const;
    return r - Math.min(0.5, Math.max(0.02, 0.2 + 0.45 * wide(at) + 0.18 * small(at)));
  });
  /** How much wider than a hem it runs past a foot, here and there. */
  const hem = walked.map((r, i) => {
    const at = [dmath.cos(i * STEP) * r, dmath.sin(i * STEP) * r, 17] as const;
    return FRONT * Math.min(1, Math.max(0, 0.45 + 1.1 * small(at)));
  });
  /** Out round every foot, `drop` of its distance less `reach` radians to either side. */
  const swell = (
    line: number[],
    reach: number,
    drop: number,
    most: (i: number) => number,
  ): void => {
    for (const f of feet)
      for (let k = -Math.ceil(reach / STEP); k <= Math.ceil(reach / STEP); k++) {
        const i = Math.round(f.a / STEP) + k;
        const off = Math.max(0, Math.abs(i * STEP - f.a) - STEP) / reach;
        if (off >= 1) continue;
        const j = (i + FINE) % FINE;
        const past = f.r + HEM + (hem[j] ?? 0);
        line[j] = Math.max(line[j] ?? 0, Math.min(most(j), past * (1 - drop * off * off)));
      }
  };
  swell(worn, 0.3, 0.16, (i) => kept[i] ?? 0);
  swell(worn, 0.12, 0.07, (i) => box(i * STEP));
  const crumbs = valueNoise(rng.fork('crumbs'), { scale: 1, octaves: 3 });
  const fine = eased(worn, 1).map((r, i) => {
    const a = i * STEP;
    const at = [dmath.cos(a) * r, dmath.sin(a) * r, 13] as const;
    const crumbled = r - Math.max(0, 0.1 + 0.34 * crumbs(at));
    return Math.min(Math.max(toEdge(a) + 0.06, crumbled), box(a));
  });
  // No crumb out of the ground right under a foot.
  swell(fine, 0.1, 0.05, (i) => box(i * STEP));
  if (n === FINE) return cleared(fine, feet, box);
  const smooth = eased(fine, Math.round(FINE / n / 2));
  const coarse = Array.from(
    { length: n },
    (_, i) => smooth[Math.round((i * FINE) / n) % FINE] ?? 0,
  );
  return cleared(coarse, feet, box);
}
