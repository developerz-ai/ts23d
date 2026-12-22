// The far wheel still reads as a wheel: open dark between the spokes, and a tyre that is neither
// the rim nor the black arch behind it. Failure first: LOD2 was one pale plate in a near-black
// tyre, so the car seemed to stand on bare discs inside oversized arches.

import { describe, expect, it } from 'bun:test';
import { boundsOf, createRng, depthView, type Mesh, merge, type Vec3 } from '@developerz.ai/ts23d';
import { corner } from '../chassis/points.ts';
import { C } from '../lib/colors.ts';
import { rimMesh, wheelMesh } from './corner.ts';

const light = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lightAt = (m: Mesh, i: number): number =>
  light([m.colors[i * 3] ?? 0, m.colors[i * 3 + 1] ?? 0, m.colors[i * 3 + 2] ?? 0]);

/** The triangles of `m` whose first vertex passes `keep`. */
const only = (m: Mesh, keep: (light: number) => boolean): Mesh => {
  const indices: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3)
    if (keep(lightAt(m, m.indices[t] ?? 0))) indices.push(...m.indices.slice(t, t + 3));
  return { ...m, indices: new Uint32Array(indices) };
};

describe('the far wheel (LOD2)', () => {
  for (const id of ['fl', 'rl'] as const) {
    const c = corner(id);
    const rim = rimMesh(2, c, createRng(1));
    it(`${id}: between a quarter and two thirds of the rim's face is dark gap`, () => {
      const parts = [only(rim, (l) => l < 0.12), only(rim, (l) => l >= 0.12)];
      const view = depthView(parts, boundsOf(rim), 1, 1, 0.002);
      const seen = [...view.part].filter((p) => p >= 0);
      const dark = seen.filter((p) => p === 0).length / seen.length;
      expect(dark).toBeGreaterThan(0.25);
      expect(dark).toBeLessThan(0.67);
    });
    it(`${id}: the tyre stands apart from the arch liner and from the rim`, () => {
      const tyre = wheelMesh(2, c);
      const mean = (m: Mesh): number => {
        const n = m.colors.length / 3;
        return Array.from({ length: n }, (_, i) => lightAt(m, i)).reduce((a, b) => a + b, 0) / n;
      };
      // Vertex colour only: the rubber strip's own albedo (0.025) is about twice the liner's 0.013.
      expect(mean(tyre)).toBeGreaterThan(0.5);
      expect(mean(only(merge([rim]), (l) => l >= 0.12))).toBeGreaterThan(light(C.liner) * 4);
    });
  }
});
