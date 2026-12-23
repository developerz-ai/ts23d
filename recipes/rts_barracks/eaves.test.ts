// The far roof covers its walls: LOD0 hides the wall's outer top edge under slates, LOD2 has none.
import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { EAVES, HALF_X, HALF_Y, WALL_T } from './plan.ts';
import { rts_barracks } from './rts_barracks.ts';

const { parts } = compiled(rts_barracks, 2);

/** Heights of the roof's lowest and highest surface over (x, y): its underside and its upper face. */
function roofOver(x: number, y: number): readonly [under: number, top: number] {
  let [under, top] = [Infinity, -Infinity];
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
      const z = u * a[2] + v * b[2] + (1 - u - v) * c[2];
      [under, top] = [Math.min(under, z), Math.max(top, z)];
    }
  }
  return [under, top];
}

/** Does a roof raised by `lift` close on the wall's outer top edge: no daylight under it, no stone over it? */
function closes(lift: number): boolean {
  for (const side of [1, -1])
    for (let k = 0; k <= 8; k++) {
      const x = HALF_X * (1.5 * (k / 8) - 0.6);
      const [under, top] = roofOver(x, side * (HALF_Y + WALL_T / 2));
      if (under + lift > EAVES || top + lift < EAVES + 0.02) return false;
    }
  return true;
}

describe('the far roof', () => {
  it('sees a deck lifted off the walls, and one sunk into them', () => {
    expect(closes(0.2)).toBe(false);
    expect(closes(-0.2)).toBe(false);
  });
  it('lies on the outer top edge of both long walls and covers it', () => {
    expect(closes(0)).toBe(true);
  });
});
