// No upper tooth comes through the lip over it. Failure first: with a fuller lip the roots of three of the
// goblin's teeth stood on its skin, and the orc's upper row lay outside.

import { expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { face_goblin, face_orc } from '../../face_demo/face_demo.ts';
import { backAt } from './far-fall.ts';

/** Turned to look the other way: `backAt` then finds the front. */
const turned = (m: Mesh): Mesh => ({
  ...m,
  positions: m.positions.map((v, i) => (i % 3 === 0 ? -v : v)),
});

for (const asset of [face_goblin, face_orc])
  it(`${asset.name}: the roots of the upper teeth are under the skin`, () => {
    const part = (name: string): Mesh => {
      const m = compiled(asset, 0).parts.find((p) => p.name === name)?.mesh;
      if (!m) throw new Error(`no ${name}`);
      return m;
    };
    const [teeth, skin] = [part('teeth'), turned(part('skin'))];
    const top = Math.max(...teeth.positions.filter((_, i) => i % 3 === 2));
    let looked = 0;
    let out = 0;
    for (let v = 0; v < teeth.positions.length; v += 3) {
      const [x = 0, y = 0, z = 0] = teeth.positions.slice(v, v + 3);
      if (z < top - 0.003) continue;
      const front = backAt(skin, y, z);
      if (front === undefined) continue;
      looked++;
      out = Math.max(out, x - -front);
    }
    expect(looked).toBeGreaterThan(20);
    expect(out).toBeLessThan(0.0005);
  }, 120_000);
