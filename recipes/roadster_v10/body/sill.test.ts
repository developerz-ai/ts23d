// The door opens over the sill, so a shut line runs between them at every LOD. Failure first: at LOD1
// and LOD2 the sill lapped 6 mm into the door, as two fixed panels may and a moving one may not.
import { describe, expect, test } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { X_DOOR_FRONT, X_DOOR_REAR } from '../dims.ts';
import { bodyPanels, quality } from './panels.ts';
import { GAP } from './regions.ts';
import { bodySurface } from './shape.ts';

/** Height of a panel's edge by station: its highest or lowest point at each x, to the millimetre. */
function edge(m: Mesh, pick: (a: number, b: number) => number): Map<number, number> {
  const at = new Map<number, number>();
  for (let i = 0; i < m.positions.length; i += 3) {
    const x = m.positions[i] ?? 0;
    if (x < X_DOOR_REAR + 0.03 || x > X_DOOR_FRONT - 0.03) continue;
    const k = Math.round(x * 1000);
    at.set(k, pick(at.get(k) ?? m.positions[i + 2] ?? 0, m.positions[i + 2] ?? 0));
  }
  return at;
}

describe('roadster_v10 sill', () => {
  test.each([1, 2] as const)('LOD%i: ends a shut line under the door', (lod) => {
    const { door, sill } = bodyPanels(
      bodySurface(),
      quality(lod, () => [1, 1, 1]),
    );
    const [foot, top] = [edge(door, Math.min), edge(sill, Math.max)];
    let stations = 0;
    for (const [x, z] of foot) {
      const under = top.get(x);
      if (under === undefined) continue;
      stations++;
      expect(z - under).toBeGreaterThan(0.6 * GAP);
      expect(z - under).toBeLessThan(2 * GAP);
    }
    expect(stations).toBeGreaterThan(2);
  });
});
