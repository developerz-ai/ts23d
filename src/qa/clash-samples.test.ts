// The samples of a wall may be thousands of millions: no more than a batch of them is ever held.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh, type Vec3 } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { clashes } from './clash.ts';
import { samplesNear } from './clash-samples.ts';
import type { Volume } from './clash-sweep.ts';
import { c } from './finding-fixtures.ts';

/** Triangles 90 m wide, a millimetre apart, from 2 m up. */
const panels = (n: number): Mesh => ({
  positions: Float32Array.from(
    Array.from({ length: n }, (_, i) => 2 + i / 1000).flatMap((z) => [0, 0, z, 90, 0, z, 0, 90, z]),
  ),
  normals: Float32Array.from({ length: n * 9 }, (_, i) => (i % 3 === 2 ? 1 : 0)),
  uvs: new Float32Array(n * 6),
  colors: new Float32Array(n * 9).fill(0.5),
  indices: Uint32Array.from({ length: n * 3 }, (_, i) => i),
});
const hall: Volume = { min: [-1, -1, 0], max: [91, 91, 9], inside: () => true };
/** Thin, along X: sections are cut through it as well. */
const slot: Volume = { ...hall, band: { dir: [1, 0, 0], lo: 40, hi: 40.05 } };

describe('samples near a sweep', () => {
  it('come in batches, and no more once that is enough', () => {
    for (const volume of [hall, slot]) {
      const sizes: number[] = [];
      samplesNear(panels(1), volume, (pts) => {
        sizes.push(pts.length / 3);
        return true;
      });
      expect(sizes.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(1000);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(8192);
    }
    let batches = 0;
    samplesNear(panels(3), hall, () => {
      batches++;
      return batches < 2;
    });
    expect(batches).toBe(2);
  });

  it('are asked of a wall of 1,000 panels no longer than it takes to be sure', () => {
    const floor: Vec3 = [91, 91, 1];
    const asset = compile(
      defineAsset({
        name: 'store',
        kind: 'prop',
        budget: { triangles: [2000, 2000, 2000] },
        build(ctx) {
          ctx.part('platform', box({ size: floor, at: [45, 45, 0], color: c }), {
            motion: { kind: 'slide', offset: [0, 0, 6], hz: 1 },
          });
          ctx.part('panels', panels(1000));
        },
      }),
    );
    expect(clashes(asset).map((f) => [f.part, f.message.includes('100 or more')])).toEqual([
      ['panels', true],
    ]);
  });
});
