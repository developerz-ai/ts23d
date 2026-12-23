import { describe, expect, it } from 'bun:test';
import { ELF_BUST } from '../../elf_head/build.ts';
import * as ELF from '../../elf_head/spec.ts';
import { skullLandmarks, skullOf } from '../face/skull.ts';
import type { FaceSpec } from '../face/spec.ts';
import { closedLips, earBlade, faceStructure } from './face-bands.ts';

describe('face structure on the built skin (D570–D572)', () => {
  faceStructure('elf', ELF_BUST, 0.024, 0.012);
});

describe('pointed ears (D573, D574)', () => {
  earBlade('elf', ELF_BUST, ELF.GRAFT);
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

describe('mouth', () => {
  closedLips('elf', ELF_BUST);
});
