// The far wheel still reads as a wheel: open dark between the spokes, and a tyre that is neither
// the rim nor the black arch behind it. Failure first: LOD2 was one pale plate in a near-black
// tyre, so the car seemed to stand on bare discs inside oversized arches.

import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  box,
  createRng,
  DEFAULT_SHEET,
  defineAsset,
  depthView,
  dmath,
  type Mesh,
  sheetFor,
  shellsOf,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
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

/** Mean brightness of the triangles a mesh draws: vertex colour times its strip's own albedo. */
function drawn(...meshes: readonly Mesh[]): number[] {
  const asset = defineAsset({
    name: 'far_wheel',
    kind: 'prop',
    budget: { triangles: [9999, 9999, 9999] },
    build(ctx) {
      for (const [i, m] of meshes.entries()) ctx.part(`m_${i}`, m);
    },
  });
  const { size, albedo } = sheetFor([compiled(asset, 0)], { ...DEFAULT_SHEET, size: 512 });
  return meshes.map((m) => {
    const used = [...m.indices];
    const lights = used.map((i) => {
      const [u, v] = [m.uvs[i * 2] ?? 0, m.uvs[i * 2 + 1] ?? 0];
      const [x, y] = [u, v].map((t) => Math.min(size - 1, Math.floor((t - Math.floor(t)) * size)));
      const texel = [0, 1, 2].map((k) => {
        const s = (albedo[((y ?? 0) * size + (x ?? 0)) * 4 + k] ?? 0) / 255;
        return s <= 0.04045 ? s / 12.92 : dmath.pow((s + 0.055) / 1.055, 2.4);
      });
      return light(texel.map((t, k) => t * (m.colors[i * 3 + k] ?? 0)) as unknown as Vec3);
    });
    return lights.reduce((a, b) => a + b, 0) / used.length;
  });
}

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
    it(`${id}: well and lip are one dish, with no slit between them seen from the side`, () => {
      // The dish and five loose spokes in front of it.
      expect(shellsOf(rim)).toHaveLength(6);
    });
    it(`${id}: the tyre stands apart from the arch liner and from the rim`, () => {
      const arch = box({ size: [1, 0.01, 1], color: C.liner, strip: 'plastic' });
      const [liner = 0, tyre = 0, lip = 0] = drawn(
        arch,
        wheelMesh(2, c),
        only(rim, (l) => l >= 0.12),
      );
      expect(tyre).toBeGreaterThan(liner * 5);
      expect(lip).toBeGreaterThan(tyre * 5);
    });
  }
});
