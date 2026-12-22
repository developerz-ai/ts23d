// The human bust's far face (D614, D615): lips, mouth line and brows inked into the mesh, eyes with
// an iris. (The goblin gives no far forms and keeps its plain far face; the elf has its own file.)

import { beforeAll, describe, expect, it } from 'bun:test';
import type { CompiledAsset, Mesh } from '@developerz.ai/ts23d';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { human_head } from '../../human_head/human_head.ts';
import { BUILD, built, expectDarkMouth, expectInkedFace, part } from './bust-checks.ts';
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
    const [r, g, b] = e.colours.iris;
    /** Vertices in the iris's colour, in the lid's shadow (a third at most) or out of it. */
    const irisAt = (m: Mesh): number => {
      let n = 0;
      for (let i = 0; i < m.colors.length; i += 3) {
        const lit = (m.colors[i + 2] ?? 0) / b;
        const off = [r, g].map((c, k) => Math.abs((m.colors[i + k] ?? 0) - c * lit));
        if (lit > 0.66 && lit < 1.01 && Math.max(...off) < 0.01) n++;
      }
      return n;
    };
    // An iris in the white's own colour: nothing left to find.
    const blind = { ...e, colours: { ...e.colours, iris: e.colours.sclera } };
    expect(irisAt(eyeball(blind, 0.01))).toBe(0);
    for (const eye of ['eye_l', 'eye_r'])
      expect({ eye, seen: irisAt(part(far, eye)) >= 4 }).toEqual({ eye, seen: true });
  });
});
