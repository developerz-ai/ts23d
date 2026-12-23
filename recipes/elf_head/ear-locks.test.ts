// The elf's long ears stay clear of the long hair. It was combed back past them and nothing checked it: a
// change to the cheek moved the locks, and three strings hung across the shell.

import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { styleCards } from '../_lib/face/hair-cards.ts';
import { ELF_BUST } from './build.ts';
import { elf_head } from './elf_head.ts';
import { elfCardHair, overEar } from './hair.ts';
import { SK } from './spec.ts';

const onEar = (m: Mesh | null | undefined): number => {
  if (!m) throw new Error('no hair');
  let n = 0;
  for (let i = 0; i < m.positions.length; i += 3)
    if (overEar([m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0])) n++;
  return n;
};

describe('the elf’s ears', () => {
  it('have a front: ahead of the middle of the blade, not behind it or beside it', () => {
    const [a, b, c] = [SK.earLobe, SK.earTop, SK.earTip];
    const mid = [0, 1, 2].map((i) => ((a[i] ?? 0) + (b[i] ?? 0) + (c[i] ?? 0)) / 3);
    const at = (x: number, z = 0): Vec3 => [(mid[0] ?? 0) + x, mid[1] ?? 0, (mid[2] ?? 0) + z];
    expect(overEar(at(0.008))).toBe(true);
    expect(overEar(at(-0.008))).toBe(false);
    expect(overEar(at(0.008, 0.08))).toBe(false);
  });

  it('carry no lock at LOD0 and LOD1', () => {
    for (const lod of [0, 1] as const)
      expect(onEar(compiled(elf_head, lod).parts.find((p) => p.name === 'hair')?.mesh)).toBe(0);
  }, 120_000);

  it('would carry some, combing alone', () => {
    const { stray: _stray, ...combed } = elfCardHair(ELF_BUST, 0, () => 1);
    expect(onEar(styleCards(combed, 0, createRng(1)))).toBeGreaterThan(0);
  }, 120_000);
});
