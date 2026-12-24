// Mud in the fringe. Failure first (D1429): wolf, fox, bear and tiger had mud on the paws and a belly as if
// brushed. A glued lock is told from the rest of the coat by its own light: wet, and so dark, where it leaves
// the skin, dried pale at the point.
import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { amur_tiger } from '../../amur_tiger/amur_tiger.ts';
import { brown_bear } from '../../brown_bear/brown_bear.ts';
import { fox } from '../../fox/fox.ts';
import { wolf } from '../../wolf/wolf.ts';

const partOf = (asset: typeof fox, lod: 0 | 1, name: string): Mesh => {
  const m = compiled(asset, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name}`);
  return m;
};

/** The roots of the glued locks: triangles more than 2.3 times as light at one corner as at another. */
function glued(fur: Mesh): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  const light = (v: number): number =>
    (fur.colors[v * 3] ?? 0) + (fur.colors[v * 3 + 1] ?? 0) + (fur.colors[v * 3 + 2] ?? 0);
  for (let t = 0; t < fur.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => fur.indices[t + k] ?? 0);
    const l = v.map(light);
    if (Math.max(...l) < 2.3 * Math.min(...l)) continue;
    const mean = (k: number): number =>
      v.reduce((s, i) => s + (fur.positions[i * 3 + k] ?? 0) / 3, 0);
    out.push({ x: mean(0), y: mean(1), z: mean(2) });
  }
  return out;
}

describe.each([
  ['wolf', wolf],
  ['fox', fox],
  ['brown bear', brown_bear],
  ['tiger', amur_tiger],
] as const)('the mud on the %s', (_, asset) => {
  const skin = partOf(asset, 0, 'body');
  const heights = Array.from(
    { length: skin.positions.length / 3 },
    (_v, i) => skin.positions[i * 3 + 2] ?? 0,
  );
  const top = heights.reduce((a, b) => Math.max(a, b), 0);

  it.each([0, 1] as const)('hangs in the belly fringe on both sides at LOD%i', (lod) => {
    const low = glued(partOf(asset, lod, 'fur')).filter(({ z }) => z > 0.3 * top && z < 0.7 * top);
    for (const side of [1, -1])
      expect(low.filter(({ y }) => y * side > 0).length).toBeGreaterThan(lod === 0 ? 60 : 15);
  });

  it('hangs in the fringe only: none on the back', () => {
    const all = glued(partOf(asset, 0, 'fur'));
    const high = all.filter(({ z }) => z > 0.75 * top).length;
    expect(high).toBeLessThan(0.02 * all.length);
  });
});
