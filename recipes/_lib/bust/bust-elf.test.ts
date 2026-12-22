// The bust's far LODs on the elf (bust.test.ts has the goblin and says what each defect was): LOD2's
// face keeps LOD1's planes and has its lips, mouth line and brows inked into the mesh (D614, D615).

import { beforeAll, describe, it } from 'bun:test';
import type { CompiledAsset } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../elf_head/build.ts';
import { elf_head } from '../../elf_head/elf_head.ts';
import {
  BUILD,
  built,
  expectClothSection,
  expectDarkMouth,
  expectFacePlanes,
  expectInkedFace,
  expectTrueSleeves,
} from './bust-checks.ts';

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
  it('fails on grey sleeves (D578): garment UVs hold the strip’s scale on every triangle', () => {
    expectTrueSleeves(near);
  });
  it('fails on a dark arm cut (D579): the sawn section is the cloth it cuts, in shade', () => {
    expectClothSection(near, ELF_BUST);
  });
  it('fails on a mask without a mouth: lips, a dark line corner to corner and brows are inked', () => {
    expectInkedFace(far, ELF_BUST);
  });
  it('the ink is the bust’s own colours, not the skin’s', () => {
    expectDarkMouth(far, ELF_BUST);
  });
});
