// Litter lies on the patch and the scar on the bole. Failure first: twigs and the end of a shed limb stuck
// out over the rim of the patch into the air, and cones were drawn inside out.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rayHit } from '../_lib/finish/field.ts';
import { reachOf } from '../_lib/trees/litter.ts';
import { pine } from './pine.ts';

const part = (lod: 0 | 1 | 2, name: string): Mesh => {
  const m = compiled(pine, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};
/** The flat patch alone: what lies on it stands higher. */
const patchOf = (m: Mesh): Mesh => {
  const indices = m.indices.filter((_, i) => {
    const t = i - (i % 3);
    return [0, 1, 2].every(
      (k) => Math.abs((m.positions[(m.indices[t + k] ?? 0) * 3 + 2] ?? 0) - 0.005) < 1e-6,
    );
  });
  return { ...m, indices };
};

describe('the ground under the pine', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: twigs, cones, limbs and roots of the grass lie on the patch, not beside it`, () => {
      const ground = part(lod, 'ground');
      const patch = patchOf(ground);
      let [low, over] = [0, 0];
      for (let i = 0; i < ground.positions.length; i += 3) {
        const [x = 0, y = 0, z = 0] = ground.positions.subarray(i, i + 3);
        // Tips of grass may lean over the rim: that is what they are there for.
        if (z < 0.006 || z > 0.06) continue;
        low++;
        if (!rayHit(patch, [x, y, 1], [0, 0, -1])) over++;
      }
      expect(low).toBeGreaterThan(lod === 0 ? 1500 : 30);
      expect(over / low).toBeLessThan(0.02);
    });

  it('LOD2 is the bare patch', () => {
    expect(part(2, 'ground').indices.length / 3).toBeLessThan(10);
  });

  it('reachOf stops at the rim of the patch, whichever way one looks', () => {
    const patch = patchOf(part(0, 'ground'));
    const reach = reachOf(patch);
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * 2 * Math.PI;
      const r = 0.95 * reach(a);
      expect(rayHit(patch, [r * dmath.cos(a), r * dmath.sin(a), 1], [0, 0, -1])).not.toBeNull();
    }
  });
});

it('the scar is part of the roots at LOD0 alone, and its wood is laid on the bark, not in it', () => {
  const [near, mid] = [part(0, 'roots'), part(1, 'roots')];
  expect(near.indices.length / 3 - mid.indices.length / 3).toBeGreaterThan(100);
  // From outside, at the middle of the scar: the first thing one meets is bare wood, paler than bark.
  const [c, s] = [dmath.cos(-0.62), dmath.sin(-0.62)];
  const hit = rayHit(near, [3 * c, 3 * s, 1.72], [-c, -s, 0]);
  expect(hit).not.toBeNull();
  expect(dmath.hypot(hit?.[0] ?? 0, hit?.[1] ?? 0)).toBeWithin(0.35, 0.65);
});
