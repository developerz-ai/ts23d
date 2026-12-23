// The far hair reaches as far down the back as the near one, and lies on the clothes. Failure first: it was a
// stump that ended inside the collar.

import { expect, it } from 'bun:test';
import { box, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { face_elf } from '../../face_demo/face_demo.ts';
import { backAt, farFall, OFF } from './far-fall.ts';

const part = (lod: 0 | 2, name: string): Mesh => {
  const m = compiled(face_elf, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name} at LOD${lod}`);
  return m;
};
const lowest = (m: Mesh): number => Math.min(...m.positions.filter((_, i) => i % 3 === 2));

it('LOD2: the elf’s hair falls to where the near strands end, outside the clothes', () => {
  const [strands, hair, clothes] = [part(0, 'hair_strands'), part(2, 'hair'), part(2, 'clothes')];
  // The mass under it ends there too, inside the clothes: what counts is what stands out of them.
  let seen = Number.POSITIVE_INFINITY;
  for (let v = 0; v < hair.positions.length; v += 3) {
    const [x = 0, y = 0, z = 0] = hair.positions.slice(v, v + 3);
    const cloth = backAt(clothes, y, z);
    if (cloth !== undefined && x < cloth - 0.002) seen = Math.min(seen, z);
  }
  expect(Math.abs(seen - lowest(strands))).toBeLessThan(0.05);
}, 120_000);

it('is rooted in the hair above and lies off what is under it below', () => {
  const under = box({ size: [0.1, 1, 1], at: [0, 0, -0.5], color: [1, 1, 1] });
  const fall = farFall(under, [0, 0, 0.2], 1, [0.5, 0.4, 0.2]);
  const xs = [...fall.positions.filter((_, i) => i % 3 === 0)];
  for (const [row, x] of xs.entries()) expect(x).toBeCloseTo(-0.05 + (row < 5 ? OFF : -OFF), 5);
});
