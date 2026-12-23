// The Delver far away, as an engine draws him. Failure first: one looked down into a boot (14 cm²) and up
// both sleeves past his hands (8 and 11).

import { describe, expect, it } from 'bun:test';
import { backViews, type Lod, triangleCount } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import { rts_worker } from './rts_worker.ts';

/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [Lod, string, number][] = [
  [2, 'boot_r', 5],
  [2, 'arm_l_fore', 5],
  [2, 'arm_r_fore', 5],
];

it('LOD2: the pick runs out to a point, no open end to look into', () => {
  const head = compiled(rts_worker, 2).parts.find((p) => p.name === 'tool_head')?.mesh;
  if (!head) throw new Error('no pick');
  // Every edge has a face on either side of it.
  const at = (i: number): string =>
    head.positions.slice((head.indices[i] ?? 0) * 3, (head.indices[i] ?? 0) * 3 + 3).join();
  const edges = new Map<string, number>();
  for (let i = 0; i < head.indices.length; i++) {
    const key = [at(i), at(i % 3 === 2 ? i - 2 : i + 1)].sort().join('|');
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  expect(edges.size).toBeGreaterThan(10);
  expect([...edges.values()].filter((n) => n !== 2)).toEqual([]);
});

describe('no hole where an engine draws one side of a face', () => {
  for (const [lod, part, most] of PARTS)
    it(`LOD${lod}: ${part}`, () => {
      const asset = compiled(rts_worker, lod);
      // A part that is not there shows no back either.
      const mesh = asset.parts.find((p) => p.name === part)?.mesh;
      expect(mesh ? triangleCount(mesh) : 0).toBeGreaterThan(0);
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.004).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 120_000);
});
