import { expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { surface } from '../bust/kit.ts';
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
  count: 170,
  long: 0.0095,
  wide: 0.0009,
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
  expect(left).toBe(170 * 5);
  expect(right).toBe(left);
});

it('cover the brow: no stretch of it is bare', () => {
  const near = Array.from({ length: 20 }, () => 0);
  for (let i = 0; i < m.positions.length; i += 3) {
    const [x = 0, y = 0] = m.positions.slice(i, i + 2);
    const k = Math.floor(((dmath.atan2(y, x) - 0.2) / 0.5) * 20);
    if (y > 0 && k >= 0 && k < 20) near[k] = (near[k] ?? 0) + 1;
  }
  expect(Math.min(...near)).toBeGreaterThan(12);
});
