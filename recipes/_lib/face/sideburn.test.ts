import { describe, expect, it } from 'bun:test';
import { createRng, type Field, type Vec3 } from '@developerz.ai/ts23d';
import { hairline as elfLine } from '../../elf_head/hair.ts';
import * as ELF from '../../elf_head/spec.ts';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { hairline as humanLine } from '../../human_head/hair.ts';
import * as HUMAN from '../bust/human/spec.ts';
import { browTone } from './bust-skin.ts';
import { capLineOf, hairlineOf, sideburnOf } from './hairline.ts';
import { faceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { combedDown } from './sideburn.ts';

/** How far above the tragion the hair in front of the ear ends, metres: the lowest point of the
 *  column a centimetre in front of it where hair grows. */
function burnEnd(line: Field, tragion: Vec3, s: number): number {
  for (let up = -0.005; up < 0.09; up += 0.001)
    if (line([tragion[0] + 0.012 * s, tragion[1], tragion[2] + up * s]) <= 0) return up;
  return Number.POSITIVE_INFINITY;
}

const combed = Object.values(CHARACTERS)
  .filter((c) => c.hair.cut === 'short' || c.hair.cut === 'long')
  .map((c) => ({ c, head: faceHead(c.character, createRng(1)) }));

describe('hair in front of the ears', () => {
  it('fails on a head shaved at the sides: it reaches the tragion on every combed head', () => {
    expect(combed.length).toBeGreaterThanOrEqual(3);
    for (const { c, head } of combed) {
      const t = head.map(LEFT.tragion);
      // The cap's own line, forehead to nape in one sweep, is what every head used to have.
      expect(burnEnd(capLineOf(head, c.hair.cut), t, head.scale)).toBeGreaterThan(0.02);
      expect(burnEnd(hairlineOf(head, c.hair), t, head.scale)).toBeLessThan(0.008);
    }
    expect(burnEnd(humanLine, HUMAN.SK.tragion, 1)).toBeLessThan(0.008);
    expect(burnEnd(elfLine, ELF.SK.tragion, 1)).toBeLessThan(0.008);
  });

  it('stops short of the ear itself, and of the cheek', () => {
    for (const { c, head } of combed) {
      const line = hairlineOf(head, c.hair);
      const t = head.map(LEFT.tragion);
      expect(line(t)).toBeGreaterThan(0);
      expect(
        line([t[0] + 0.04 * head.scale, t[1] * 0.9, t[2] + 0.01 * head.scale]),
      ).toBeGreaterThan(0);
    }
  });

  it('its locks lie down the cheek, where the comb sweeps the rest back', () => {
    const back = (): Vec3 => [-1, 0, 0];
    for (const { c, head } of combed) {
      const t = head.map(LEFT.tragion);
      const comb = combedDown(back, capLineOf(head, c.hair.cut), sideburnOf(head), head.scale);
      const s = head.scale;
      expect(comb([t[0] + 0.012 * s, t[1], t[2] + 0.012 * s], [0, 1, 0])[2]).toBeLessThan(-0.9);
      expect(comb(head.map(MIDLINE.occiput), [-1, 0, 0])).toEqual([-1, 0, 0]);
    }
  });
});

describe('brows', () => {
  it('fails on brown brows under blond hair: they are the hair’s own colour', () => {
    const lum = (v: Vec3): number => 0.21 * v[0] + 0.72 * v[1] + 0.07 * v[2];
    for (const { c } of combed) {
      const k = c.character.tone.cavity;
      const { root } = c.hair;
      const old: Vec3 = [
        (root[0] * 0.6 + k[0]) * 0.42,
        (root[1] * 0.6 + k[1]) * 0.42,
        (root[2] * 0.6 + k[2]) * 0.42,
      ];
      const tone = browTone(c.character, c.hair);
      expect(lum(tone) / lum(root)).toBeGreaterThan(0.85);
      expect(lum(tone) / lum(root)).toBeLessThan(1.4);
      if (root[0] > 0.3) expect(lum(old) / lum(root)).toBeLessThan(0.85);
    }
  });
});
