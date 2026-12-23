// The elf's face: full cheeks under high bones, and brows that do not frown.

import { describe, expect, it } from 'bun:test';
import { sculptField } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { bustEdits } from '../_lib/bust/bust.ts';
import { ELF_BUST } from './build.ts';
import { elf_head } from './elf_head.ts';
import { SK } from './spec.ts';

describe('the elf’s cheek', () => {
  // (Mid-way between the two, no deeper than the straight line from one to the other.)
  it('runs from the cheekbone to the jaw with no hollow', () => {
    const { field } = sculptField(bustEdits(ELF_BUST, 4, 0).edits, {
      color: ELF_BUST.spec.skin,
      mirror: 'y',
    });
    const x = (SK.zygion[0] + SK.cheilion[0]) / 2;
    const side = (z: number): number => {
      let y = 0.1;
      while (y > 0 && field([x, y, z]) > 0) y -= 0.0002;
      return y;
    };
    const [top, low] = [SK.cheek[2], SK.cheilion[2] - 0.01];
    const mid = (top + low) / 2;
    expect((side(top) + side(low)) / 2 - side(mid)).toBeLessThan(0);
  }, 120_000);
});

describe('the elf’s brows', () => {
  it('start level with their arch, not under it', () => {
    const m = compiled(elf_head, 1).parts.find((p) => p.name === 'brows')?.mesh;
    if (!m) throw new Error('no brows');
    const heights = (from: number, to: number): number => {
      const zs: number[] = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const y = m.positions[i + 1] ?? 0;
        if (y > from && y < to) zs.push(m.positions[i + 2] ?? 0);
      }
      expect(zs.length).toBeGreaterThan(5);
      return zs.reduce((s, z) => s + z, 0) / zs.length;
    };
    const y0 = Math.abs(SK.brow[1]);
    expect(heights(y0 * 0.42, y0 * 0.75)).toBeGreaterThan(heights(y0 * 0.9, y0 * 1.2) - 0.0025);
  }, 120_000);
});
