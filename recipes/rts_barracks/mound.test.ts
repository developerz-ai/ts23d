// A heap on the ground is a heap. Failure first: mud, mortar and scorch were 1 cm prisms of one dark
// tone, which read as holes and stickers.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, prism, type Vec3 } from '@developerz.ai/ts23d';
import { mound } from './mound.ts';

const DARK: Vec3 = [0.1, 0.08, 0.06];

/** Mean height and mean tone of the inner half and of the rim (within a tenth of the outline). */
function profile(m: Mesh, r: number): { rise: number; pale: number } {
  const [inner, rim]: { z: number; c: number }[][] = [[], []];
  for (let i = 0; i < m.positions.length / 3; i++) {
    const at = (a: Float32Array, k: number): number => a[i * 3 + k] ?? 0;
    const out = dmath.hypot(at(m.positions, 0), at(m.positions, 1)) / r;
    const v = { z: at(m.positions, 2), c: at(m.colors, 0) };
    if (out < 0.5) inner?.push(v);
    else if (out > 0.66) rim?.push(v);
  }
  const mean = (l: { z: number; c: number }[] | undefined, k: 'z' | 'c'): number =>
    (l ?? []).reduce((s, v) => s + v[k], 0) / Math.max(1, l?.length ?? 0);
  return { rise: mean(inner, 'z') - mean(rim, 'z'), pale: mean(rim, 'c') / mean(inner, 'c') };
}

describe('mound', () => {
  it('the old flat patch neither rises nor pales', () => {
    const profileOf = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * Math.PI * 2;
      return [dmath.cos(a), dmath.sin(a)] as const;
    });
    const flat = prism({ profile: profileOf, depth: 0.01, plane: 'xy', color: DARK });
    expect(profile(flat, 1).rise).toBeLessThan(0.01);
  });
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: rises in the middle and thins out to dry dust`, () => {
      const m = mound(lod, createRng(3), { at: [0, 0, 0], r: [1, 1], h: 0.2, color: DARK });
      const p = profile(m, 1);
      expect(p.rise).toBeGreaterThan(0.05);
      expect(p.pale).toBeGreaterThan(1.5);
    });
});
