// The far spray: a whole branch of a broadleaf crown, metres across, in one cell. The other broadleaf
// cells are twigs of some sixty leaves; on the few big cards of a far tree each of those came out a
// metre long. Here leaves four texels long stand in tufts along the side branches, so that a card six
// metres wide shows leaves of a hand's length, with sky between the tufts and shade under them.

import { createRng, dmath } from '../../core/index.ts';
import type { Canvas } from './canvas.ts';
import { at, curve, dim, drawStem, LEAF, vary } from './foliage-common.ts';
import { Foliage } from './foliage-raster.ts';

/** A leaf's length and width, in cells. */
const LONG = 0.038;
const WIDE = 0.027;
const BRANCHES = 15;
/** Tufts sit at these places along a branch. */
const TUFTS = [0.4, 0.7, 1] as const;
/** Leaves of a tuft in the shade behind it, and in the light. */
const SHADED = 14;
const LIT = 11;
/** Drawn this much smaller, for no leaf to reach the border of the cell, which the sheet's painter fills
 * by drawing its last texels out: a leaf there would become a stripe. */
const FIT = 0.88;
const MARGIN = 0.045;
/** Nor does a leaf hang lower than this: the foot of the cell is the bare stem's. */
const LOWEST = 0.16;

/** The crown's middle and its half-width and half-height, as the ends of its branches reach. */
const CROWN = { x: 0.5, y: 0.52, wide: 0.43, high: 0.42 } as const;

/** How far it is from a point in the crown to its edge, going `angle` (0 = up, + to the right). */
function toEdge(x: number, y: number, angle: number): number {
  const [px, py] = [(x - CROWN.x) / CROWN.wide, (y - CROWN.y) / CROWN.high];
  const [dx, dy] = [dmath.sin(angle) / CROWN.wide, dmath.cos(angle) / CROWN.high];
  const [a, b, c] = [dx * dx + dy * dy, px * dx + py * dy, px * px + py * py - 1];
  const inner = b * b - a * c;
  return inner > 0 ? Math.max(0.05, (Math.sqrt(inner) - b) / a) : 0.05;
}

const inside = (v: number): number => Math.min(1 - MARGIN, Math.max(MARGIN, v));

export function paintSpray(c: Canvas, seed: number): void {
  const rng = createRng(seed);
  const f = new Foliage(c, FIT);
  const main = curve(
    0.5,
    0,
    0.5 + rng.range(-0.05, 0.05),
    0.45,
    0.5 + rng.range(-0.04, 0.04),
    0.84,
  );
  const branches = Array.from({ length: BRANCHES }, (_, k) => {
    const t = 0.1 + (0.85 * k) / (BRANCHES - 1);
    const i = at(main, t);
    const [bx, by] = [main.x[i] ?? 0.5, main.y[i] ?? 0.5];
    const side = k % 2 === 0 ? 1 : -1;
    // Steeper the higher it stands, and out to the ragged edge of a round crown: on a level top the cards
    // of a tree drew straight lines across it.
    const angle = side * (1.75 - 1.4 * t + rng.range(-0.15, 0.15));
    const long = toEdge(bx, by, angle) * rng.range(0.78, 1);
    const [ex, ey] = [bx + dmath.sin(angle) * long, by + dmath.cos(angle) * long];
    return curve(bx, by, (bx + ex) / 2, (by + ey) / 2 + 0.05 * long, ex, ey, 12);
  });
  const tufts = branches.flatMap((b) =>
    TUFTS.map((t) => {
      const i = at(b, t);
      return {
        x: (b.x[i] ?? 0.5) + rng.range(-0.02, 0.02),
        y: (b.y[i] ?? 0.5) + rng.range(-0.02, 0.02),
        r: rng.range(0.036, 0.06),
      };
    }),
  );
  const leaves = (count: number, low: number, tone: (up: number) => number): void => {
    for (const tuft of tufts)
      for (let k = 0; k < count; k++) {
        const turn = rng.range(0, 2 * Math.PI);
        const out = tuft.r * Math.sqrt(rng.next());
        const [dx, dy] = [out * dmath.cos(turn), 0.8 * out * dmath.sin(turn)];
        const long = LONG * rng.range(0.8, 1.15);
        const x = inside(tuft.x + dx);
        const y = Math.max(LOWEST, inside(tuft.y + dy + low));
        // Pointing out of the tuft, as far as a leaf's own length keeps in the cell.
        const angle = dmath.atan2(dx, dy + 0.3 * tuft.r) + rng.range(-0.7, 0.7);
        f.leaf(
          'ovate',
          x,
          y,
          angle,
          long,
          WIDE * (long / LONG),
          dim(vary(rng, LEAF.birch, 0.2), tone(dy / tuft.r)),
        );
      }
  };
  leaves(SHADED, -0.014, () => 0.45);
  drawStem(f, main, 0.014, 0.004, LEAF.twig);
  for (const b of branches) drawStem(f, b, 0.007, 0.003, LEAF.twig);
  leaves(LIT, 0.006, (up) => 0.96 + 0.22 * up);
  f.finish(0.5, 0.45);
}
