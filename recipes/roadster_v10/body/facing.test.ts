// The emblem and the fuel flap face out of the body they sit on. Their profiles ran down the
// axis, so both were drawn from behind: dark where they should shine, gone where backs are culled.
import { describe, expect, test } from 'bun:test';
import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { emblem, fuelDoor } from './details.ts';
import { bodySurface } from './shape.ts';

/** Smallest dot of a mesh normal with `n`. */
const least = ({ normals: N }: Mesh, n: Vec3): number => {
  let min = 1;
  for (let i = 0; i < N.length; i += 3)
    min = Math.min(min, (N[i] ?? 0) * n[0] + (N[i + 1] ?? 0) * n[1] + (N[i + 2] ?? 0) * n[2]);
  return min;
};

describe('roadster_v10 badges and flap', () => {
  test('the emblem faces along its normal', () => {
    for (const n of [
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ] as const satisfies readonly Vec3[])
      expect(least(emblem([0, 0, 0], n, 0.034), n)).toBeGreaterThan(0);
  });

  test('the fuel flap faces up off the haunch it lies on', () => {
    const { flap } = fuelDoor(bodySurface());
    // The disc and its rolled edge; the hinge straps under it look every way.
    let up = 0;
    let down = 0;
    for (let i = 2; i < flap.normals.length; i += 3) {
      if ((flap.normals[i] ?? 0) > 0.9) up++;
      if ((flap.normals[i] ?? 0) < -0.9) down++;
    }
    expect(up).toBeGreaterThan(60);
    expect(down).toBeLessThan(10);
  });
});
