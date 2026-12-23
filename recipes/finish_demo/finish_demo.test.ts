// A cask is built of staves: boards on end. Failure first: the lathe wraps the strip round the barrel,
// so its grain (and the ends of the strip's floor boards) lay across every stave.

import { describe, expect, it } from 'bun:test';
import { lathe, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { uprightShare } from '../_lib/wood/grain.ts';
import { finish_demo } from './finish_demo.ts';

/** The tall faces only: hoops, rivets and the bung are lower than a stave's 7 cm pieces (LOD0). */
const TALL = 0.05;

const cask = (lod: 0 | 1 | 2): Mesh => {
  const m = compiled(finish_demo, lod).parts.find((p) => p.name === 'cask')?.mesh;
  if (!m) throw new Error('no cask');
  return m;
};

describe('the cask', () => {
  it('sees a wrapped barrel: its grain runs round', () => {
    const wrapped = lathe({
      profile: [
        [0.24, 0],
        [0.28, 0.4],
        [0.24, 0.8],
      ],
      segments: 28,
      faceted: true,
      color: [1, 1, 1],
      strip: 'steel_painted',
      uv: 'metres',
    });
    expect(uprightShare(wrapped, TALL)).toBeLessThan(0.05);
  });
  for (const lod of [0, 1, 2] as const)
    it(`has its grain up the staves at LOD${lod}`, () => {
      expect(uprightShare(cask(lod), TALL)).toBeGreaterThan(0.95);
    });
});
