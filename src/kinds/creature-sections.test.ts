import { expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '../core/index.ts';
import type { Field } from '../primitives/index.ts';
import type { Bones } from './creature-bones.ts';
import { chestSection } from './creature-sections.ts';
import { bonesOf } from './creature-skeleton.ts';

/** Every line of the ribcage walked from the midline to its first way out. */
function walked(b: Bones, f: Field): { width: number; depth: number } {
  const rib = b.trunk[0];
  if (!rib) return { width: 0, depth: 0 };
  const step = b.height / 1000;
  const exit = (from: Vec3, dir: Vec3): number => {
    let t = 0;
    while (
      t < b.height &&
      f([from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t]) < 0
    )
      t += step;
    return t;
  };
  let best = { width: 0, depth: 0 };
  for (let i = 0; i <= 16; i++) {
    const x = rib.at[0] + rib.r[0] * (-0.8 + 1.6 * (i / 16));
    let half = 0;
    for (let j = 0; j <= 40; j++)
      half = Math.max(
        half,
        exit([x, 0, rib.at[2] + rib.r[2] * (-0.9 + 1.8 * (j / 40))], [0, 1, 0]),
      );
    if (2 * half <= best.width) continue;
    const c: Vec3 = [x, 0, rib.at[2]];
    best = { width: 2 * half, depth: exit(c, [0, 0, 1]) + exit(c, [0, 0, -1]) };
  }
  return best;
}

const b = bonesOf({
  skeleton: 'quadruped',
  mass: 40,
  length: 1.15,
  height: 0.8,
  colours: {
    coat: [0.3, 0.3, 0.3],
    nose: [0, 0, 0],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.1, 0.1],
  },
});

it('a trunk with holes ends at the first one, as a walk out from the midline finds it', () => {
  const rng = createRng(9);
  const rib = b.trunk[0];
  if (!rib) throw new Error('no ribcage');
  for (let n = 0; n < 12; n++) {
    const [rx, ry, rz] = [rng.range(0.6, 1.4), rng.range(0.4, 1.5), rng.range(0.6, 1.3)];
    // An egg off the ribcage's centre, with bubbles in it.
    const bubbles = Array.from({ length: 14 }, () => ({
      at: rib.at.map((v, k) => v + rng.range(-1, 1) * (rib.r[k] ?? 0)),
      r: rng.range(0.004, 0.05),
    }));
    const f: Field = (p) => {
      const q = [0, 1, 2].map(
        (k) => ((p[k] ?? 0) - (rib.at[k] ?? 0)) / ((rib.r[k] ?? 1) * ([rx, ry, rz][k] ?? 1)),
      );
      const egg = dmath.hypot(q[0] ?? 0, q[1] ?? 0, q[2] ?? 0) - 1;
      const holes = bubbles.map(
        ({ at, r }) =>
          r - dmath.hypot(p[0] - (at[0] ?? 0), p[1] - (at[1] ?? 0), p[2] - (at[2] ?? 0)),
      );
      return Math.max(egg, ...holes);
    };
    const { width, depth } = chestSection(b, f);
    expect({ width, depth }).toEqual(walked(b, f));
  }
});

it('a field that never ends stops at the animal’s height; an empty one has no section', () => {
  const all = chestSection(b, () => -1);
  expect({ width: all.width, depth: all.depth }).toEqual(walked(b, () => -1));
  expect(all.width).toBeGreaterThanOrEqual(2 * b.height);
  expect(chestSection(b, () => 1)).toEqual({ width: 0, depth: 0, ratio: 0, swell: 0 });
  // A height with no thousandth: no step to probe with, so nothing is measured (it never ended).
  const speck = { ...b, height: Number.MIN_VALUE };
  expect(chestSection(speck, () => 1).width).toBe(0);
});
