// Five animals' worth of neck, not five lengths of hose: each its own length and girth, thick where
// it leaves the shoulders, its head as big as it can carry and at its own height. And claws that could
// carry weight. As first built the necks differed by 11 % in length and in nothing else.

import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { assetShells } from '../../src/qa/connections-shells.ts';
import { HYDRA_SPEC } from './anatomy.ts';
import { HYDRA_PLAN, hydra } from './hydra.ts';
import { HEAD_IDS, NECK_IDS } from './necks.ts';

const SLOW = 240_000;

const chain = (id: string) => {
  const c = HYDRA_PLAN.chains.find((x) => x.id === id);
  if (!c) throw new Error(`no chain ${id}`);
  return c;
};
const spread = (v: readonly number[]): number => Math.max(...v) / Math.min(...v);
/** Skin radius of a neck at `u` of its stations, before relief. */
const girth = (id: string, u: number): number => {
  const r = HYDRA_SPEC.chains.find((c) => c.name === id)?.radius ?? [];
  return Array.isArray(r) ? (r[Math.round(u * (r.length - 1))] ?? 0) : 0;
};

describe('the necks', () => {
  it('differ in length and girth by a fifth to two fifths', () => {
    for (const v of [
      NECK_IDS.map((id) => chain(id).links.reduce((t, l) => t + l.length, 0)),
      NECK_IDS.map((id) => girth(id, 0.5)),
    ]) {
      expect(spread(v)).toBeGreaterThan(1.2);
      expect(spread(v)).toBeLessThan(1.45);
    }
  });

  it('taper from a thick root', () => {
    for (const id of NECK_IDS) expect(girth(id, 0) / girth(id, 1)).toBeGreaterThan(2.6);
  });

  it('hold the heads at five heights, a quarter of a metre apart or more', () => {
    const z = HEAD_IDS.map((id) => chain(id).links[0]?.bone.head[2] ?? 0).sort((a, b) => a - b);
    for (let i = 1; i < z.length; i++) expect((z[i] ?? 0) - (z[i - 1] ?? 0)).toBeGreaterThan(0.25);
  });
});

it(
  'claws are short and thick: about twice as long as wide',
  () => {
    const claws = assetShells(compiled(hydra, 0)).filter((s) => s.part === 'claws');
    expect(claws).toHaveLength(20);
    for (const { mesh } of claws) {
      // Long way: the farthest two points. Wide way: a round section of the same volume and length.
      const P = mesh.positions;
      const at = (i: number): Vec3 => [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
      let long = 0;
      for (let i = 0; i < P.length; i += 3)
        for (let j = i + 3; j < P.length; j += 3) {
          const [a, b] = [at(i), at(j)];
          long = Math.max(long, dmath.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
        }
      let volume = 0;
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at((mesh.indices[t + k] ?? 0) * 3)) as [
          Vec3,
          Vec3,
          Vec3,
        ];
        volume +=
          (a[0] * (b[1] * c[2] - b[2] * c[1]) -
            a[1] * (b[0] * c[2] - b[2] * c[0]) +
            a[2] * (b[0] * c[1] - b[1] * c[0])) /
          6;
      }
      const wide = 2 * Math.sqrt(Math.abs(volume) / (Math.PI * long));
      expect(long / wide).toBeLessThan(3.4);
    }
  },
  SLOW,
);
