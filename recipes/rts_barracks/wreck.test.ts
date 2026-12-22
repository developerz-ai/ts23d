// Everything in a ruin lies on something. Failure first: scaffold poles leaned at places picked by eye
// and stopped short of the wall, and one wear pass painted charred beams as pale as fresh stone.

import { describe, expect, it } from 'bun:test';
import { boundsOf, createRng, dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { COURSE, HALF_X, PLINTH, WALL_T } from './plan.ts';
import { leaningPole } from './timber.ts';
import { fallenLift, rubble } from './wreck.ts';

const TOP = PLINTH + 5 * COURSE;
const FX = HALF_X + WALL_T / 2;

/** How far (m) the front wall's top arris is from the nearest triangle that crosses it, near y0. */
function clearOfArris(m: Mesh, y0: number): number {
  let best = Number.POSITIVE_INFINITY;
  const p = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => p(m.indices[t + k] ?? 0));
    for (let k = 0; k < 3; k++) {
      const [a, b] = [tri[k], tri[(k + 1) % 3]];
      if (!a || !b || Math.min(Math.abs(a[1] - y0), Math.abs(b[1] - y0)) > 0.2) continue;
      if (a[2] > TOP === b[2] > TOP) continue;
      const s = (TOP - a[2]) / (b[2] - a[2]);
      best = Math.min(best, Math.abs(a[0] + (b[0] - a[0]) * s - FX));
    }
  }
  return best;
}

describe('fallen scaffold', () => {
  const lift = (reach: number): Mesh =>
    fallenLift(0, [FX + 2, -6, 0], [FX + reach, -6, TOP], 1.5, 0.9, createRng(4));
  it('sees a lift that stops short of the wall', () => {
    expect(clearOfArris(lift(0.15), -6.75)).toBeGreaterThan(0.05);
  });
  it('both standards bear on the wall and run on past it', () => {
    for (const y of [-6.72, -5.28]) expect(clearOfArris(lift(0), y)).toBeLessThan(0.02);
    expect(boundsOf(lift(0)).max[2]).toBeGreaterThan(TOP + 0.4);
  });
});

describe('a loose standard', () => {
  it('bears on the arris it leans over', () => {
    const p = leaningPole(0, [FX + 1.9, -6, 0], [FX, -6, TOP], 0.5, 0.065);
    expect(clearOfArris(p, -6)).toBeLessThan(0.02);
    expect(boundsOf(p).min[2]).toBeCloseTo(-0.015, 2);
  });
});

describe('rubble', () => {
  const heap = rubble(0, createRng(9), [0, 0, 0], [4, 6, 2.4], 70, 0);
  it('keeps the charred beams apart from the stones, and black', () => {
    if (!heap.beams) throw new Error('no beams');
    expect(Math.max(...heap.beams.colors)).toBeLessThan(0.1);
  });
  it('settles into heaps, never into cairns: wider than it is high', () => {
    const b = boundsOf(heap.stones);
    expect(b.max[2]).toBeLessThan(1.8);
    expect(dmath.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1])).toBeGreaterThan(b.max[2] * 4);
  });
});
