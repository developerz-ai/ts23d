// The bust's far LODs hold the head's planes (D551): LOD2 keeps the brow over the eye sockets, the
// nose and the lips that LOD1 has (a face box at half the head's cell), and LOD1's skin paint is
// filtered over each vertex's faces, not point-sampled into triangle-wide blotches (D552). Read on the goblin here, on the elf in
// bust-elf.test.ts, on the human in bust-human.test.ts.

import { beforeAll, describe, expect, it } from 'bun:test';
import type { CompiledAsset, Vec3 } from '@developerz.ai/ts23d';
import { GOBLIN_BUST } from '../../goblin_head/build.ts';
import { goblin_head } from '../../goblin_head/goblin_head.ts';
import { GOBLIN_OUTFIT } from '../../goblin_head/outfit.ts';
import { bustEdits } from './bust.ts';
import {
  BUILD,
  built,
  edgeNoise,
  expectDarkMouth,
  expectFacePlanes,
  expectInkedFace,
  expectTrueSleeves,
  expectWholeLids,
  part,
} from './bust-checks.ts';
import { bustForm } from './draped.ts';

describe('goblin bust', () => {
  let near: CompiledAsset;
  let far: CompiledAsset;
  beforeAll(() => {
    near = built(goblin_head, 1);
    far = built(goblin_head, 2);
  }, BUILD);

  it('fails on a melted far face (D551): LOD2 keeps the sockets, nose and lips LOD1 has', () => {
    expectFacePlanes(near, far, GOBLIN_BUST);
  });

  it('fails on a goblin without a mouth at LOD2: lips, a dark line and brows are inked', () => {
    expectInkedFace(far, GOBLIN_BUST);
    expectDarkMouth(far, GOBLIN_BUST);
  });

  it('fails on torn skin beside the far eyes', () => {
    expectWholeLids(far, GOBLIN_BUST);
  });

  it('fails on blotchy LOD1 paint (D552): the 1 cm vertices filter the paint, not sample it', () => {
    // Point-sampled, the paint's millimetre speckle and crevices jumped 0.028 (head) and 0.036
    // (bust) a goblin edge; LOD0's own 6 mm head is 0.014.
    expect(edgeNoise(part(near, 'head'))).toBeLessThan(0.022);
    expect(edgeNoise(part(near, 'bust'))).toBeLessThan(0.03);
  });

  it('fails on grey sleeves (D578): garment UVs hold the strip’s scale on every triangle', () => {
    expectTrueSleeves(near);
  });

  it('fails on skin meshed under the clothes (D584): the skin ends a finger under the neckline', () => {
    // The skull stage's own neck and shoulders were meshed whole under the vest and shirt.
    const form = bustForm(GOBLIN_BUST, bustEdits(GOBLIN_BUST, 2, 1).skin.field);
    const under = (p: Vec3): number => {
      const q = form.locate(p);
      return (q.t - GOBLIN_OUTFIT.shows(q.a)) * form.length(q.a);
    };
    for (const [built, name] of [
      [near, 'bust'],
      [far, 'head'],
    ] as const) {
      const m = part(built, name);
      let deep = 0;
      for (let i = 0; i < m.positions.length / 3; i++)
        if (
          under([
            m.positions[i * 3] ?? 0,
            m.positions[i * 3 + 1] ?? 0,
            m.positions[i * 3 + 2] ?? 0,
          ]) > (built === far ? 0.036 : 0.025)
        )
          deep++;
      expect({ name, deep }).toEqual({ name, deep: 0 });
    }
  });
});
