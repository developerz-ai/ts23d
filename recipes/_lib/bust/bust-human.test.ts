// The human bust's far face (D614, D615): lips, mouth line and brows inked into the mesh, eyes with
// an iris. (The goblin gives no far forms and keeps its plain far face; the elf has its own file.)

import { beforeAll, describe, expect, it } from 'bun:test';
import type { CompiledAsset, Mesh } from '@developerz.ai/ts23d';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { human_head } from '../../human_head/human_head.ts';
import { BUILD, built, expectDarkMouth, expectInkedFace } from './bust-checks.ts';
import { eyeball } from './eye.ts';
import * as HUMAN from './human/spec.ts';

describe('human bust', () => {
  let far: CompiledAsset;
  beforeAll(() => {
    far = built(human_head, 2);
  }, BUILD);

  it('fails on a mask without a mouth: lips, a dark line corner to corner and brows are inked', () => {
    expectInkedFace(far, HUMAN_BUST);
  });
  it('the ink is the bust’s own colours, not the skin’s', () => {
    expectDarkMouth(far, HUMAN_BUST);
  });
  it('fails on a blind far eye: four vertices or more stand on the iris, in its colour', () => {
    const e = HUMAN.EYE;
    const irisAt = (m: Mesh): number => {
      let n = 0;
      for (let i = 0; i < m.positions.length / 3; i++)
        if (
          Math.abs((m.colors[i * 3] ?? 0) - e.colours.iris[0]) < 0.02 &&
          Math.abs((m.colors[i * 3 + 2] ?? 0) - e.colours.iris[2]) < 0.02
        )
          n++;
      return n;
    };
    // The near ball at the far LOD's old 1 cm cell: no vertex in the iris's own colour.
    expect(irisAt(eyeball(e, 0.01))).toBe(0);
    expect(irisAt(eyeball(e, e.r * 0.6, 0, true))).toBeGreaterThanOrEqual(4);
  });
});
