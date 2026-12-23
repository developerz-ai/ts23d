// The emblem and the fuel flap face out of the body they sit on. Their profiles ran down the
// axis, so both were drawn from behind: dark where they should shine, gone where backs are culled.
// Measured on the triangles' winding, which is what an engine culls by, and on the normals.
import { describe, expect, test } from 'bun:test';
import { cross, dot, type Mesh, normalize, sub, type Vec3 } from '@developerz.ai/ts23d';
import { emblem, fuelDoor } from './details.ts';
import { bodySurface } from './shape.ts';

/** Each triangle: where it is, which way its winding faces, and its corners' normals. */
const faces = (m: Mesh): { mid: Vec3; way: Vec3; normals: Vec3[] }[] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const pick = (from: Float32Array): [Vec3, Vec3, Vec3] => {
      const at = (k: number): Vec3 => {
        const i = (m.indices[t * 3 + k] ?? 0) * 3;
        return [from[i] ?? 0, from[i + 1] ?? 0, from[i + 2] ?? 0];
      };
      return [at(0), at(1), at(2)];
    };
    const [a, b, c] = pick(m.positions);
    return {
      mid: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3],
      way: normalize(cross(sub(b, a), sub(c, a))),
      normals: pick(m.normals),
    };
  });

describe('roadster_v10 badges and flap', () => {
  test('the emblem faces along its normal', () => {
    for (const n of [
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ] as const satisfies readonly Vec3[]) {
      const all = faces(emblem([0, 0, 0], n, 0.034));
      expect(all.length).toBeGreaterThan(20);
      for (const { way, normals } of all)
        for (const v of [way, ...normals]) expect(dot(v, n)).toBeGreaterThan(0);
    }
  });

  test('the fuel flap faces up off the haunch it lies on, and down when it stands open', () => {
    const { flap } = fuelDoor(bodySurface());
    // The upper disc and its rolled edge, the lower disc; the hinge straps look every way.
    const up = faces(flap).filter(({ way }) => way[2] > 0.9);
    const down = faces(flap).filter(({ way }) => way[2] < -0.9);
    expect(up.length).toBeGreaterThan(30);
    expect(down.length).toBeGreaterThan(30);
    const height = (of: typeof up): number => of.reduce((z, f) => z + f.mid[2], 0) / of.length;
    expect(height(up)).toBeGreaterThan(height(down));
    // Lit from the side they are seen from.
    for (const { way, normals } of [...up, ...down])
      for (const v of normals) expect(dot(v, way)).toBeGreaterThan(0);
  });
});
