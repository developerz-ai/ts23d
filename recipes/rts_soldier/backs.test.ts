// The Warden far away, as an engine draws him. Failure first: one looked through his helmet's neck guard
// (33 cm²), through the thigh plates from across the other leg (44), into a boot and up both sleeves.

import { describe, expect, it } from 'bun:test';
import { backViews, compile, type Lod } from '@developerz.ai/ts23d';
import { backsSeen } from '../_lib/backs.ts';
import { rts_soldier } from './rts_soldier.ts';

/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [Lod, string, number][] = [
  [2, 'helmet', 0.5],
  [2, 'tasset_l', 0.5],
  [2, 'tasset_r', 0.5],
  [2, 'boot_r', 5],
  [2, 'arm_l_fore', 3],
];

describe('no hole where an engine draws one side of a face', () => {
  for (const [lod, part, most] of PARTS)
    it(`LOD${lod}: ${part}`, () => {
      const asset = compile(rts_soldier, { lod });
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.004).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 60_000);
});

it('lays no face on the back of another: where both sides are drawn, the thigh plates were striped', () => {
  const asset = compile(rts_soldier, { lod: 2 });
  for (const name of ['tasset_l', 'tasset_r']) {
    const mesh = asset.parts.find((p) => p.name === name)?.mesh;
    const corner = (v: number): string =>
      [0, 1, 2].map((k) => (mesh?.positions[v * 3 + k] ?? 0).toFixed(5)).join();
    const ids = Array.from(mesh?.indices ?? []);
    const faces = ids.flatMap((v, i) =>
      i % 3 ? [] : [[v, ids[i + 1] ?? 0, ids[i + 2] ?? 0].map(corner).sort().join('|')],
    );
    expect(faces.length).toBeGreaterThan(0);
    expect(new Set(faces).size).toBe(faces.length);
  }
});
