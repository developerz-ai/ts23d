// The elf's long hair at the far LODs (D585, D586, D588), measured on the compiled LOD1 and LOD2:
// the locks lie on the hair shell and hang down the back instead of fanning out as wide slabs
// (LOD0's: p90 16 mm, p99 47 mm off what is under them; the fall hangs free by design), they
// cover the scalp, no far lock grows over an ear, and the hair renders the same colour at LOD1
// and LOD2.

import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { cardStandoff, hairLook, quantile } from '../_lib/bust/hair.ts';
import { hairValue, styleCards } from '../_lib/face/hair-cards.ts';
import { ELF_BUST } from './build.ts';
import { elf_head } from './elf_head.ts';
import { elfCardHair, FOOT, hairline } from './hair.ts';
import { SK } from './spec.ts';

const near = compiled(elf_head, 1);
const far = compiled(elf_head, 2);
const mm = (m: number): number => Math.round(m * 10000) / 10;
const lum = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const skull: Vec3 = [(SK.glabella[0] + SK.occiput[0]) / 2, 0, SK.euryon[2]];

describe('elf hair at LOD2 (D585, D588)', () => {
  // Before: p90 86 mm, p99 131 mm — a fan of 11 cm wide slabs standing off the skull; laid flat,
  // the slabs were wire at its outline and lay over the ears.
  it('is the shell and its fall, with no card to stand off the head or lie over an ear', () => {
    expect(far.parts.map((p) => p.name)).not.toContain('hair');
  });

  it('covers the scalp in the hair’s colour, and hangs behind the neck to the collar', () => {
    const look = hairLook(far, { centre: skull, line: hairline });
    expect(look.rays).toBeGreaterThan(150);
    const [r, g, b] = look.color;
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b * 1.4);
    const back = hairValue(far, [SK.occiput[0], 0, FOOT + 0.07], [-1, 0, 0]);
    const skin = hairValue(far, [SK.glabella[0], 0, SK.glabella[2] + 0.02], [1, 0, 0]);
    // Gold hair, not the fair skin of a bare nape.
    expect(back[2] / back[0]).toBeLessThan((skin[2] / skin[0]) * 0.8);
  });
});

describe('elf hair at LOD1 (D586)', () => {
  // Before: p99 76 mm, the farthest 133 mm — the fall left the occiput straight back.
  it('lies on the head and hangs', () => {
    const d = cardStandoff(near);
    expect(mm(quantile(d, 0.99))).toBeLessThan(60);
    expect(mm(quantile(d, 1))).toBeLessThan(100);
  });
});

describe('elf crown at LOD1', () => {
  // Before: 0.82, one bare disc of painted cap, three centimetres wide, over the forehead.
  it('is covered by locks from the hairline back', () => {
    const line = (p: Vec3): number =>
      Math.max(hairline(p) + 0.008, SK.glabella[0] - 0.07 - p[0], SK.euryon[2] + 0.03 - p[2]);
    const look = hairLook(near, { centre: skull, line, rays: 3000 });
    expect(look.rays).toBeGreaterThan(100);
    expect(look.cards).toBeGreaterThan(0.9);
  }, 120_000);
});

describe('elf hair colour across LODs (D586)', () => {
  // Seen from the top, the back and the side (the mean of the three: one spot is one lock).
  it('renders the hair the same colour at LOD1 and LOD2', () => {
    const value = (a: typeof near): number =>
      VIEWS.reduce((s, dir) => s + lum(hairValue(a, skull, dir)), 0) / VIEWS.length;
    expect(Math.abs(value(far) / value(near) - 1)).toBeLessThan(0.1);
  }, 120_000);

  // Its brightness matched and its hue did not: at red 1.88 × green, an orange cap on a gold head.
  it('keeps the near hair’s gold at LOD2', () => {
    const red = (a: typeof near): number =>
      VIEWS.reduce((s, dir) => s + ratio(hairValue(a, skull, dir)), 0) / VIEWS.length;
    const ratio = (c: Vec3): number => c[0] / c[1];
    expect(Math.abs(red(far) / red(compiled(elf_head, 0)) - 1)).toBeLessThan(0.06);
  }, 120_000);
});

const VIEWS: readonly Vec3[] = [
  [-0.3, 0.2, 1],
  [-1, 0.3, 0.5],
  [-0.2, 1, 0.4],
];

describe('elf sideburns at LOD1', () => {
  it('are short locks before both ears, not paint one LOD early', () => {
    /** Vertices of hair ahead of the tragion on each side, within 3 cm of its height. */
    const ahead = (m: Mesh | null | undefined): [number, number] => {
      const n: [number, number] = [0, 0];
      for (let i = 0; i < (m?.positions.length ?? 0); i += 3) {
        const [x = 0, y = 0, z = 0] = m?.positions.slice(i, i + 3) ?? [];
        if (x > SK.tragion[0] && Math.abs(z - SK.tragion[2]) < 0.03) n[y > 0 ? 0 : 1]++;
      }
      return n;
    };
    for (const n of ahead(near.parts.find((p) => p.name === 'hair')?.mesh))
      expect(n).toBeGreaterThan(12);
    // They alone are there: the rest of the hair keeps behind the ears.
    const style = elfCardHair(ELF_BUST, 1, () => 1);
    const layers = style.layers.filter((l) => l.name !== 'hair_burn');
    for (const n of ahead(styleCards({ ...style, layers }, 1, createRng(1))))
      expect(n).toBeLessThan(3);
  });
});
