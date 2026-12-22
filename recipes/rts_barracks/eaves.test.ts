// The far roof covers its walls: LOD0 hides the wall's outer top edge under slates, LOD2 has none.
import { describe, expect, it } from 'bun:test';
import { compile, type Vec3 } from '@developerz.ai/ts23d';
import { EAVES, HALF_X, HALF_Y, WALL_T } from './plan.ts';
import { rts_barracks } from './rts_barracks.ts';

const { parts } = compile(rts_barracks, { lod: 2 });

/** Height of the roof's upper face over (x, y): its highest surface there. */
function roofOver(x: number, y: number): number {
  let top = -Infinity;
  for (const p of parts) {
    if (!/^roof/.test(p.name) || !p.mesh) continue;
    const { positions, indices } = p.mesh;
    const at = (i: number): Vec3 => {
      const k = (indices[i] ?? 0) * 3;
      return [positions[k] ?? 0, positions[k + 1] ?? 0, positions[k + 2] ?? 0];
    };
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
      const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
      if (Math.min(u, v, 1 - u - v) < -1e-6) continue;
      top = Math.max(top, u * a[2] + v * b[2] + (1 - u - v) * c[2]);
    }
  }
  return top;
}

describe('the far roof', () => {
  it('lies over the outer top edge of both long walls', () => {
    for (const side of [1, -1])
      for (let k = 0; k <= 8; k++) {
        const x = HALF_X * (1.5 * (k / 8) - 0.6);
        expect(roofOver(x, side * (HALF_Y + WALL_T / 2))).toBeGreaterThan(EAVES + 0.02);
      }
  });
});
