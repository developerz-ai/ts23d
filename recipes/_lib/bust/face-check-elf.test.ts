import { beforeAll, describe, expect, it } from 'bun:test';
import { sculptField } from '@developerz.ai/ts23d';
import { builtHair, ELF_BUST } from '../../elf_head/build.ts';
import * as ELF from '../../elf_head/spec.ts';
import { skullLandmarks, skullOf } from '../face/skull.ts';
import type { FaceSpec } from '../face/spec.ts';
import { type BustRecipe, bustEdits } from './bust.ts';
import { BUILD } from './bust-checks.ts';
import { graftFrame } from './ear-graft.ts';
import { earBlade, faceStructure } from './face-bands.ts';
import { thicknessAt } from './face-check.ts';
import { add, mul } from './kit.ts';

describe('face structure on the built skin (D570–D572)', () => {
  faceStructure('elf', ELF_BUST, 0.024, 0.012);
});

describe('pointed ears (D573, D574)', () => {
  earBlade('elf', ELF_BUST, ELF.GRAFT);
  // The far LOD sculpts no features (stage 2): the graft is not there, the ear needs a blade
  // of its own (elf_head/build.ts `builtHair`).
  const far = (hair: BustRecipe['hair']): number => {
    const b: BustRecipe = { ...ELF_BUST, hair, outfit: () => [] };
    const f = sculptField(bustEdits(b, 2, 2).edits, { color: b.spec.skin, mirror: 'y' }).field;
    const { f: fr, length } = graftFrame(ELF.SK, ELF.GRAFT);
    const at = (t: number): number => thicknessAt(f, add(fr.o, mul(fr.u, length * t)), fr.w);
    return Math.min(at(0.5), at(0.8));
  };
  const cell = ELF_BUST.cells.head[2];
  let bare = Number.NaN;
  let bladed = Number.NaN;
  beforeAll(() => {
    bare = far(ELF_BUST.hair);
    bladed = far(builtHair);
  }, BUILD);
  it('elf: at LOD2 the bust alone has no ear its 2.4 cm cell can hold', () => {
    expect(bare).toBeLessThan(cell * 0.9);
  });
  it('elf: at LOD2 the built skin carries an ear blade no thinner than its cell to the tip', () => {
    expect(bladed).toBeGreaterThanOrEqual(cell * 0.9);
  });
  it('elf: the old tip stood beside the crown (+0.37 H over the eye line), inside the hair', () => {
    const race: FaceSpec = {
      ...ELF.CHARACTER.race,
      ears: { length: 1.7, tip: [0.2, 0.065, 0.26], out: 13 },
    };
    const k = skullLandmarks(skullOf({ ...ELF.CHARACTER, race }, ELF.SPEC));
    expect((k.earTip[2] - k.eye[2]) / ELF.H).toBeGreaterThan(0.25);
  });
  it('elf: the tip ends between the brow and the crown, clear of the skull’s side', () => {
    const k = ELF.SK;
    const up = (k.earTip[2] - k.eye[2]) / ELF.H;
    expect(up).toBeGreaterThan((k.brow[2] - k.eye[2]) / ELF.H);
    expect(up).toBeLessThan(0.25);
    expect((Math.abs(k.earTip[1]) - k.euryon[1]) / ELF.H).toBeGreaterThanOrEqual(0.13);
  });
});
