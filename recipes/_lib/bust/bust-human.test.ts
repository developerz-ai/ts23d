// The human bust's far face (D614, D615): lips, mouth line and brows inked into the mesh, eyes with
// an iris. (The goblin's is in bust.test.ts, the elf's in bust-elf.test.ts.)

import { beforeAll, describe, expect, it } from 'bun:test';
import type { CompiledAsset, Mesh } from '@developerz.ai/ts23d';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { human_head } from '../../human_head/human_head.ts';
import { HERO_OUTFIT } from '../../human_head/outfit.ts';
import { bustEdits } from './bust.ts';
import { BUILD, built, expectDarkMouth, expectInkedFace, front, part } from './bust-checks.ts';
import { expectWorn } from './drape/worn-checks.ts';
import { bustForm } from './draped.ts';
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
  it('fails on skin through the shirt (D61) or no neck inside its collar', () => {
    const form = bustForm(HUMAN_BUST, bustEdits(HUMAN_BUST, 2, 2).skin.field);
    expect(
      expectWorn('LOD2', part(far, 'head'), part(far, 'clothes'), form, HERO_OUTFIT),
    ).toBeGreaterThan(12);
  });
  it('fails on a neck that comes out through the shirt under its open collar', () => {
    // Looked at along rays from the front: the flared foot came through between two vertices.
    const [head, clothes] = [part(far, 'head'), part(far, 'clothes')];
    let [seen, bare] = [0, 0];
    for (let y = -0.03; y <= 0.0301; y += 0.004)
      for (let z = 0.19; z <= 0.2261; z += 0.004) {
        seen++;
        if (front(head, y, z) > front(clothes, y, z)) bare++;
      }
    expect(seen).toBeGreaterThan(100);
    expect(bare).toBe(0);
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
