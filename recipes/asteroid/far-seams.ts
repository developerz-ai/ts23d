// Which gold the far rock keeps. It has triangles for a dozen seams, and is met from any side: each side is
// due about the gold it shows near by, the side the rock is shown from before the others.

import { cross, dmath, sub, type Vec3 } from '@developerz.ai/ts23d';
import { area, bare, type Piece } from './vein-pieces.ts';

/** A far seam of fewer triangles is a splinter. */
const SEAM = 4;

/** A way the rock is looked at, and the gold it should show there, m² as seen square on: about what it
 * shows near by. */
interface Side {
  readonly from: Vec3;
  readonly due: number;
  /** What gold counts there while it is short. */
  readonly weight: number;
}
/** All sides but the underside; the one it is shown from is added, and counts for more. */
const SIDES: readonly Side[] = (
  [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
  ] as const
).map((from) => ({ from, due: 1.5, weight: 1 }));
const FACE = { due: 1.3, weight: 1.6 };

/** The mean width of a piece across its longest line, m. */
function breadth({ band }: Piece): number {
  let [size, long] = [0, 1e-6];
  for (let k = 1; k + 1 < band.length; k++) size += area(band[0], band[k], band[k + 1]);
  for (const a of band) for (const b of band) long = Math.max(long, dmath.norm(sub(a.p, b.p)));
  return size / long;
}

/** Ore (m²) that a piece shows to each side. */
function shows({ band }: Piece, sides: readonly Side[]): number[] {
  const sum = sides.map(() => 0);
  for (let k = 1; k + 1 < band.length; k++) {
    const [a, b, c] = [band[0], band[k], band[k + 1]];
    if (!a || !b || !c) continue;
    const n = cross(sub(b.p, a.p), sub(c.p, a.p));
    const size = dmath.norm(n);
    sides.forEach(({ from }, i) => {
      const seen = n[0] * from[0] + n[1] * from[1] + n[2] * from[2];
      // Nearly edge-on it is foreshortened to a line.
      if (seen > 0.4 * size) sum[i] = (sum[i] ?? 0) + seen / 2;
    });
  }
  return sum;
}

/** The unbroken runs of each vein: pieces of one that touch. (A vein may stop and go on elsewhere: taken
 * whole, it brought its loose ends along.) */
function runs(pieces: readonly Piece[]): Piece[][] {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    return r;
  };
  const names = pieces.map(({ vein, band }) =>
    band.map((c) => `${vein}/${c.p.map((v) => Math.round(v * 1e3)).join()}`),
  );
  for (const [first = '', ...others] of names)
    for (const k of others) root.set(find(k), find(first));
  const out = new Map<string, Piece[]>();
  pieces.forEach((p, i) => {
    const r = find(names[i]?.[0] ?? '');
    out.set(r, [...(out.get(r) ?? []), p]);
  });
  return [...out.values()];
}

/** The pieces of a few seams, each an unbroken run, in at most `most` triangles: always the one that gives
 * the sides still short of gold the most of it for its triangles. (Taken by size and by distance from each
 * other, two lay on one side and none on the top.) A run that is somewhere wider than `broad` m, where the
 * skin runs along its crack, is a blotch and no seam. */
export function spread(pieces: readonly Piece[], most: number, broad: number, lens: Vec3): Piece[] {
  const sides = [...SIDES, { from: lens, ...FACE }];
  const seams = runs(pieces).map((run) => ({
    shown: run
      .map((p) => shows(p, sides))
      .reduce(
        (a, b) => a.map((v, i) => v + (b[i] ?? 0)),
        sides.map(() => 0),
      ),
    pieces: run,
  }));
  /** The veins taken so far on each triangle: where two cross, the second has only what they do not share. */
  const laid = new Map<readonly number[], number[]>();
  const cost = (run: readonly Piece[]): number =>
    run.reduce(
      (n, { band, drawn }) =>
        bare(band, laid.get(drawn) ?? []).reduce((sum, poly) => sum + poly.length - 2, n),
      0,
    );
  let rest = seams.filter(
    (v) => cost(v.pieces) >= SEAM && v.pieces.every((p) => breadth(p) < broad),
  );
  const taken: Piece[] = [];
  const have = sides.map(() => 0);
  let left = most;
  for (;;) {
    // Cost and gain of every seam as this round finds them: cutting seams against each other is dear.
    const round = rest.flatMap((seam) => {
      const price = cost(seam.pieces);
      if (price <= 0 || price > left) return [];
      const gain =
        seam.shown.reduce((sum, a, i) => {
          const short = Math.max(0, (sides[i]?.due ?? 0) - (have[i] ?? 0));
          // More than is due counts against a vein: one side would glitter.
          return sum + (sides[i]?.weight ?? 1) * Math.min(a, short) - 0.5 * Math.max(0, a - short);
        }, 0) / price;
      return gain > 0 ? [{ seam, price, gain }] : [];
    });
    const [first] = round;
    if (!first) return taken;
    const { seam: best, price } = round.reduce((a, b) => (b.gain > a.gain ? b : a), first);
    left -= price;
    for (const { drawn, own } of best.pieces) laid.set(drawn, [...(laid.get(drawn) ?? []), own]);
    taken.push(...best.pieces);
    best.shown.forEach((a, i) => {
      have[i] = (have[i] ?? 0) + a;
    });
    rest = round.flatMap(({ seam }) => (seam === best ? [] : [seam]));
  }
}
