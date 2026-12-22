// The bust's far LODs on the elf (bust.test.ts has the goblin and says what each defect was): LOD2's
// face keeps LOD1's planes and has its lips, mouth line and brows inked into the mesh (D614, D615).

import { beforeAll, describe, expect, it } from 'bun:test';
import { type CompiledAsset, merge } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../elf_head/build.ts';
import { elf_head } from '../../elf_head/elf_head.ts';
import { ELF_OUTFIT } from '../../elf_head/outfit.ts';
import * as ELF from '../../elf_head/spec.ts';
import { bustEdits } from './bust.ts';
import {
  BUILD,
  built,
  expectDarkMouth,
  expectFacePlanes,
  expectInkedFace,
  expectTrueSleeves,
  expectWholeLids,
  part,
} from './bust-checks.ts';
import { dressedBusts, reach } from './drape/dressed.ts';
import { deg } from './drape/tailor.ts';
import { expectWorn } from './drape/worn-checks.ts';
import { bustForm } from './draped.ts';
import { expectEarOutline } from './ear-checks.ts';
import { mul } from './kit.ts';

describe('elf bust', () => {
  let near: CompiledAsset;
  let far: CompiledAsset;
  beforeAll(() => {
    near = built(elf_head, 1);
    far = built(elf_head, 2);
  }, BUILD);

  it('fails on a melted far face (D551): LOD2 keeps the sockets, nose and lips LOD1 has', () => {
    expectFacePlanes(near, far, ELF_BUST);
  });
  it('fails on torn skin beside the far eyes', () => {
    expectWholeLids(far, ELF_BUST);
  });
  it('fails on skin through the cape (D61) or no neck inside its collar', () => {
    // (On the form each LOD is cut on.)
    const form = (lod: 1 | 2) => bustForm(ELF_BUST, bustEdits(ELF_BUST, 2, lod).skin.field);
    const skin = merge([part(near, 'head'), part(near, 'bust')]);
    expect(expectWorn('LOD1', skin, part(near, 'clothes'), form(1), ELF_OUTFIT)).toBeGreaterThan(0);
    expect(
      expectWorn('LOD2', part(far, 'head'), part(far, 'clothes'), form(2), ELF_OUTFIT),
    ).toBeGreaterThan(0);
  });
  it('fails on a cloak that comes through the cape over it: two dark marks on each far shoulder', () => {
    const [b] = dressedBusts([['elf_head', ELF_BUST, ELF_OUTFIT]], {});
    if (!b) throw new Error('no elf');
    for (const lod of [1, 2] as const) {
      const [cloak, cape] = b.pieces(lod).filter((p) => p.strip === 'bust_wool');
      if (!cloak || !cape) throw new Error('the elf has no cloak or no cape');
      let [over, through, beside] = [0, 0, 0];
      for (let d = 10; d <= 180; d += 1.5)
        for (let t = 0.1; t < 0.55; t += 0.01) {
          const from = b.form.off(deg(d), t, 0.08);
          const inward = mul(b.form.normal(deg(d), t), -1);
          const [under, on] = [reach(cloak.mesh, from, inward), reach(cape.mesh, from, inward)];
          if (under > 0.1) continue;
          // (Above the hem no cloak shows past the cape's front edge either: its corner did.)
          if (on > 0.1) {
            beside++;
            continue;
          }
          over++;
          if (under < on) through++;
        }
      expect([lod, over > 1000, through, beside]).toEqual([lod, true, 0, 0]);
    }
  });
  it('fails on grey sleeves (D578): garment UVs hold the strip’s scale on every triangle', () => {
    expectTrueSleeves(near);
  });
  it('fails on a mask without a mouth: lips, a dark line corner to corner and brows are inked', () => {
    expectInkedFace(far, ELF_BUST);
  });
  it('the ink is the bust’s own colours, not the skin’s', () => {
    expectDarkMouth(far, ELF_BUST);
  });
  it(
    'fails on a spike or a lump for the far ear (D906): its outline keeps the near one’s area',
    () => {
      expectEarOutline(part(far, 'head'), ELF_BUST, ELF.SK, ELF.GRAFT);
    },
    BUILD,
  );
});
