// The skins of the greenskins: an orc's hide is blotched and dull, a goblin's lower lip is a lip.

import { describe, expect, it } from 'bun:test';
import { createRng, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { faceHead } from '../_lib/face/head.ts';
import { LEFT, MIDLINE } from '../_lib/face/landmarks.ts';
import { GOBLIN } from '../_lib/face/races.ts';
import { SKIN_OILY } from '../_lib/face/skin-strip.ts';
import type { Character } from '../_lib/face/spec.ts';
import { CHARACTERS } from './characters.ts';
import { face_goblin, face_orc } from './face_demo.ts';

const headOf = (c: Character) => faceHead(c, createRng(1).fork('face'));

describe('face_orc', () => {
  // Before: the brow shelf wore the glossy strip, a wet hot spot.
  it('has a dull hide: no triangle of its face on the glossy strip', () => {
    const rows = (a: typeof face_orc): number => {
      const oily = stripRect(SKIN_OILY);
      const uvs = compiled(a, 1).parts.find((p) => p.name === 'skin')?.mesh?.uvs ?? [];
      expect(uvs.length).toBeGreaterThan(1000);
      return Array.from(uvs).filter((v, i) => i % 2 === 1 && v > oily.v0 && v < oily.v1).length;
    };
    expect(rows(face_orc)).toBe(0);
    // (A goblin's nose shines.)
    expect(rows(face_goblin)).toBeGreaterThan(20);
  }, 120_000);
});

describe('face_goblin', () => {
  const { character } = CHARACTERS.goblin;
  const preset = headOf({ ...character, race: { ...character.race, mouth: GOBLIN.mouth } });
  const head = headOf(character);

  it('has a lower lip that stands 2 mm and more out past the preset’s slit', () => {
    const lip = (h: typeof head): number =>
      h.map(MIDLINE.labraleInf)[0] - h.map(MIDLINE.pogonion)[0];
    expect(lip(head) - lip(preset)).toBeGreaterThan(0.002);
  });

  it('has eyes a quarter larger than the old ones', () => {
    const { eyes } = character.race;
    const old = headOf({
      ...character,
      race: { ...character.race, eyes: { ...eyes, size: 1.42 } },
    });
    expect(head.sizeAt(LEFT.eye) / old.sizeAt(LEFT.eye)).toBeGreaterThan(1.15);
  });
});
