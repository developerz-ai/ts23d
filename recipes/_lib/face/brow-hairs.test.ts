import { expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { surface } from '../bust/kit.ts';
import { against } from './blade-facing.ts';
import { browHairs } from './brow-hairs.ts';

const R = 0.09;
const skin = surface((p: Vec3) => dmath.hypot(p[0], p[1], p[2]) - R);
const path = Array.from({ length: 9 }, (_, i): Vec3 => {
  const a = 0.2 + (0.5 * i) / 8;
  return [R * dmath.cos(a), R * dmath.sin(a), 0.01];
});
const m = browHairs({
  path,
  skin,
  thick: 0.0036,
  color: [0.1, 0.06, 0.03],
  count: 400,
  long: 0.009,
  wide: 0.00055,
  rng: createRng(4),
});

it('brows are hairs that lie on the skin, as many each side', () => {
  let [left, right] = [0, 0];
  for (let i = 0; i < m.positions.length; i += 3) {
    const [x = 0, y = 0, z = 0] = m.positions.slice(i, i + 3);
    const off = dmath.hypot(x, y, z) - R;
    // (Standing off as cards they broke into pepper; under it they are gone.)
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(0.0015);
    if (y > 0) left++;
    else right++;
  }
  expect(left).toBe(400 * 4);
  expect(right).toBe(left);
});

/** Along the brow (0 head … 1 tail) and up it, metres, of each left hair's four corners. */
const hairs = Array.from({ length: 400 }, (_, h) =>
  [0, 1, 2, 3].map((k) => {
    const i = (h * 4 + k) * 3;
    const [x = 0, y = 0, z = 0] = m.positions.slice(i, i + 3);
    return { t: (dmath.atan2(y, x) - 0.2) / 0.5, z };
  }),
);

it('grow densest over the inner third and thin out to both ends, with no bare stretch', () => {
  const rooted = Array.from({ length: 10 }, () => 0);
  for (const [root] of hairs) {
    const k = Math.min(9, Math.max(0, Math.floor((root?.t ?? 0) * 10)));
    rooted[k] = (rooted[k] ?? 0) + 1;
  }
  // (As many everywhere, side by side, they were a sticker with two cut ends.)
  const full = Math.max(...rooted);
  expect(rooted.indexOf(full)).toBeGreaterThan(0);
  expect(rooted.indexOf(full)).toBeLessThan(5);
  expect((rooted[0] ?? 0) / full).toBeLessThan(0.7);
  expect((rooted[9] ?? 0) / full).toBeLessThan(0.5);
  expect(Math.min(...rooted)).toBeGreaterThan(8);
});

it('let skin show between them inside the brow, more at its edge than in its middle', () => {
  /** The share of a patch of the brow no hair lies over: `t` along it, `z` over its middle line. */
  const bare = (t0: number, t1: number, z0: number, z1: number): number => {
    let open = 0;
    const N = 40;
    for (let i = 0; i < N * N; i++) {
      const t = t0 + ((t1 - t0) * ((i % N) + 0.5)) / N;
      const z = 0.01 + z0 + ((z1 - z0) * (Math.floor(i / N) + 0.5)) / N;
      const under = hairs.some((h) => {
        const turns = h.map((a, k) => {
          const b = h[(k + 1) % 4] ?? a;
          return Math.sign((b.t - a.t) * (z - a.z) - (b.z - a.z) * (t - a.t));
        });
        return turns.every((s) => s >= 0) || turns.every((s) => s <= 0);
      });
      if (!under) open++;
    }
    return open / (N * N);
  };
  const [middle, edge] = [bare(0.2, 0.7, -0.0015, 0.0015), bare(0.2, 0.7, 0.0028, 0.0044)];
  expect(middle).toBeGreaterThan(0.03);
  expect(middle).toBeLessThan(0.45);
  expect(edge).toBeGreaterThan(middle + 0.1);
});

it('fails on hairs turned inside out: every triangle faces the way its corners do', () => {
  // (On a sculpted brow, all folds: on a ball no hair bends far enough.)
  const folds = surface(
    (p: Vec3) =>
      dmath.hypot(p[0], p[1], p[2]) - R - 0.0008 * dmath.sin(p[1] * 900) * dmath.sin(p[2] * 1100),
  );
  const creased = browHairs({
    path,
    skin: folds,
    thick: 0.0042,
    color: [0.1, 0.06, 0.03],
    count: 400,
    long: 0.009,
    wide: 0.00055,
    rng: createRng(4),
  });
  expect(against(creased)).toBeLessThan(0.01);
});
