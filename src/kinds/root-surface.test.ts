import { expect, it } from 'bun:test';
import { dmath, type Vec3 } from '../core/index.ts';
import { sdf } from '../primitives/index.ts';
import { rootSurface } from './root-surface.ts';

const box: [Vec3, Vec3] = [
  [-0.12, -0.12, -0.12],
  [0.12, 0.12, 0.12],
];
const ball = () => {
  const asked = { n: 0 };
  const field = (p: Vec3): number => {
    asked.n++;
    return dmath.hypot(p[0], p[1], p[2]) - 0.1;
  };
  return { asked, field };
};
const RED: Vec3 = [0.5, 0.25, 0.125];

it('another cell or box is another surface, never the one kept', () => {
  const { field } = ball();
  const fine = rootSurface(field, box, 0.02, RED);
  const coarse = rootSurface(field, box, 0.04, RED);
  expect(coarse.positions.length).toBeLessThan(fine.positions.length);
  const half = rootSurface(field, [box[0], [0.12, 0.12, 0]], 0.04, RED);
  expect(half.positions).not.toEqual(coarse.positions);
});

it('is sdf’s own mesh, meshed once and tinted for each caller', () => {
  const { asked, field } = ball();
  const red = rootSurface(field, box, 0.02, RED);
  const once = asked.n;
  const blue = rootSurface(field, box, 0.02, [0, 0, 1]);
  expect(asked.n).toBe(once);
  expect(red).toEqual(sdf({ field, bounds: box, resolution: 0.02, color: () => RED }));
  expect(blue).toEqual(sdf({ field, bounds: box, resolution: 0.02, color: () => [0, 0, 1] }));
});

it('hands out its own copy: editing one caller’s mesh does not reach the next', () => {
  const { field } = ball();
  const first = rootSurface(field, box, 0.02, RED);
  const want = structuredClone(first);
  for (const a of [first.positions, first.normals, first.uvs, first.colors, first.indices])
    a.fill(0);
  expect(rootSurface(field, box, 0.02, RED)).toEqual(want);
});
