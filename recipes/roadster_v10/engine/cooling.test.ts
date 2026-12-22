// The radiator fans hold together: every blade grows out of its motor hub. Failure first: at LOD1 the
// hub had four sides, 32 mm to a flat, and blades rooted at 34 mm stood beside it on nothing.

import { describe, expect, it } from 'bun:test';
import { cross, dmath, dot, type Mesh, shellsOf, sub, type Vec3 } from '@developerz.ai/ts23d';
import { cooling } from './cooling.ts';

const at = (m: Mesh, corner: number): Vec3 => {
  const i = (m.indices[corner] ?? 0) * 3;
  return [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
};

/** The pieces of the fan about `y`, `z`: triangles of the hub, and corners of each blade. */
function fan(m: Mesh, y: number, z: number): { hub: [Vec3, Vec3, Vec3][]; blades: Vec3[][] } {
  const hub: [Vec3, Vec3, Vec3][] = [];
  const blades: Vec3[][] = [];
  for (const { triangles } of shellsOf(m)) {
    const tris = triangles.map((t): [Vec3, Vec3, Vec3] => [
      at(m, t * 3),
      at(m, t * 3 + 1),
      at(m, t * 3 + 2),
    ]);
    const all = tris.flat();
    const off = all.map((p) => dmath.hypot(p[1] - y, p[2] - z));
    const x = all.map((p) => p[0]);
    const depth = Math.max(...x) - Math.min(...x);
    if (Math.max(...off) < 0.05 && depth > 0.05) hub.push(...tris);
    // Not the pulleys further back.
    else if (Math.min(...x) > 1.5 && Math.max(...off) < 0.17 && depth < 0.03) blades.push(all);
  }
  return { hub, blades };
}

/** Whether `p` is inside the convex body `hub`, by a millimetre. */
const inside = (hub: readonly [Vec3, Vec3, Vec3][], p: Vec3): boolean =>
  hub.every(([a, b, c]) => {
    const n = cross(sub(b, a), sub(c, a));
    return dot(n, sub(p, a)) < -0.001 * dmath.norm(n);
  });

describe('roadster_v10 radiator fans', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: all seven blades of each fan are rooted in its hub`, () => {
      const m = cooling(lod);
      for (const y of [-0.19, 0.19]) {
        const { hub, blades } = fan(m, y, 0.39);
        expect(hub.length).toBeGreaterThan(8);
        expect(blades).toHaveLength(7);
        // A blade's root has two corners: with both inside, its whole edge is.
        const rooted = blades.map((b) => new Set(b.filter((p) => inside(hub, p)).map(String)).size);
        expect(Math.min(...rooted)).toBeGreaterThanOrEqual(2);
      }
    });
});
