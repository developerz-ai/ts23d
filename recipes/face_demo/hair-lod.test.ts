// The face library's hair at LOD1, measured on the compiled heads: from the front hairline back the
// cap is under locks, and none of them stands off the head as a bent plank.

import { describe, expect, it } from 'bun:test';
import { createRng, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { hairLook } from '../_lib/bust/hair.ts';
import { PLINTH_TOP } from '../_lib/face/bust.ts';
import { hairSculpt } from '../_lib/face/hair.ts';
import { hairlineOf } from '../_lib/face/hairline.ts';
import { faceHead } from '../_lib/face/head.ts';
import { LEFT, MIDLINE } from '../_lib/face/landmarks.ts';
import { BASE_Z } from '../_lib/face/torso-form.ts';
import { CHARACTERS } from './characters.ts';
import { face_dwarf, face_elf, face_human, face_orc } from './face_demo.ts';

const LIFT = PLINTH_TOP - BASE_Z;
const down = (p: Vec3): Vec3 => [p[0], p[1], p[2] - LIFT];

/** The share of the hair ahead of the ears, seen from outside, that is cards and not the cap. */
function frontCover(name: 'human' | 'elf' | 'dwarf'): number {
  const { character, hair } = CHARACTERS[name];
  const head = faceHead(character, createRng(1).fork('face'));
  const s = head.scale;
  const line = hairlineOf(head, hair);
  const ear = head.map(LEFT.tragion);
  const top = head.map(LEFT.earTop)[2] + 0.02 * s;
  const front = (p: Vec3): number => {
    const q = down(p);
    return Math.max(line(q) + 0.008 * s, ear[0] - q[0], top - q[2]);
  };
  const asset = { human: face_human, elf: face_elf, dwarf: face_dwarf }[name];
  const look = hairLook(compiled(asset, 1), {
    centre: [ear[0], 0, ear[2] + 0.06 * s + LIFT],
    line: front,
    part: 'hair_strands',
    rays: 2500,
  });
  expect(look.rays).toBeGreaterThan(100);
  return look.cards;
}

describe('face library hair at LOD1', () => {
  // Before: 0.33, 0.53 and 0.37 of it: a bare cap under a few bent cards.
  it.each(['human', 'elf', 'dwarf'] as const)(
    '%s: locks cover the crown from the front hairline',
    (name) => {
      expect(frontCover(name)).toBeGreaterThan(0.7);
    },
    120_000,
  );

  // Before: 12.6 mm: ragged cards, and tufts in the air before the forehead.
  it('orc: the crest’s bristles lie on the crest', () => {
    const { character, hair } = CHARACTERS.orc;
    const head = faceHead(character, createRng(1).fork('face'));
    const cap = hairSculpt(head, hair, 1);
    const cards = compiled(face_orc, 1).parts.find((p) => p.name === 'hair_strands')?.mesh;
    if (!cap || !cards) throw new Error('the orc has no crest');
    const brow = head.map(MIDLINE.glabella)[0] - 0.06 * head.scale;
    const off: number[] = [];
    for (let i = 0; i < cards.positions.length; i += 3) {
      const at = [0, 1, 2].map((k) => cards.positions[i + k] ?? 0) as unknown as Vec3;
      const p = down(at);
      if (p[0] > brow) off.push(cap.field(p));
    }
    expect(off.length).toBeGreaterThan(20);
    expect(Math.max(...off)).toBeLessThan(0.008);
  }, 120_000);
});
