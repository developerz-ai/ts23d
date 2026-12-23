// What a bust's face has at LOD1, a step back from the portrait: a dark line across the mouth, a line
// over each eye, and ears that are leaves (mid-lid.ts, far-ear.ts). Its 1 cm cells averaged all three
// away.

import { describe, expect, it } from 'bun:test';
import type { CompiledAsset, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../elf_head/build.ts';
import { elf_head } from '../../elf_head/elf_head.ts';
import * as ELF from '../../elf_head/spec.ts';
import { GOBLIN_BUST } from '../../goblin_head/build.ts';
import { goblin_head } from '../../goblin_head/goblin_head.ts';
import * as GOBLIN from '../../goblin_head/spec.ts';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { human_head } from '../../human_head/human_head.ts';
import { ORC_BUST } from '../../orc_head/build.ts';
import { orc_head } from '../../orc_head/orc_head.ts';
import * as ORC from '../../orc_head/spec.ts';
import { type SkullLandmarks, skullLandmarks, skullOf } from '../face/skull.ts';
import type { BustRecipe } from './bust.ts';
import { BUILD, built, part } from './bust-checks.ts';
import { expectEarOutline } from './ear-checks.ts';
import { aperture } from './face-forms.ts';

const BUSTS = {
  human: { asset: human_head, bust: HUMAN_BUST },
  elf: { asset: elf_head, bust: ELF_BUST },
  goblin: { asset: goblin_head, bust: GOBLIN_BUST },
  orc: { asset: orc_head, bust: ORC_BUST },
} as const;

const marks = (b: BustRecipe): SkullLandmarks => {
  if (!b.skull) throw new Error('a skull bust');
  return skullLandmarks(skullOf(b.skull, b.spec));
};
const lum = (m: Mesh, i: number): number =>
  0.2126 * (m.colors[i * 3] ?? 0) +
  0.7152 * (m.colors[i * 3 + 1] ?? 0) +
  0.0722 * (m.colors[i * 3 + 2] ?? 0);

/** How much of the eye's width, in twelfths, has a vertex on the upper lid's margin at most half as
 *  light as the cheek; and how many tenths of the mouth's line, middle to corner, have one at most
 *  0.6 as light. */
function lines(a: CompiledAsset, b: BustRecipe): { lids: number; mouth: number } {
  const m = part(a, 'head');
  const k = marks(b);
  const { upper } = aperture(k, b.eye);
  const [ex, , ez] = b.eye.centre;
  const { r } = b.eye;
  const cheek: number[] = [];
  const lid: Array<{ y: number; l: number }> = [];
  const mouth: Array<{ y: number; l: number }> = [];
  for (let i = 0; i < m.positions.length / 3; i++) {
    const [x, y, z] = [0, 1, 2].map((e) => m.positions[i * 3 + e] ?? 0) as unknown as Vec3;
    if (y < 0) continue;
    const l = lum(m, i);
    if (
      Math.abs(y - Math.abs(k.cheek[1])) < 0.014 &&
      Math.abs(z - k.cheek[2]) < 0.014 &&
      x > ex - r
    )
      cheek.push(l);
    const over = upper(y, z) / r;
    if (x > ex - 0.2 * r && z > ez - 0.2 * r && over > -0.15 && over < 0.22) lid.push({ y, l });
    const inMouth = y < Math.abs(k.cheilion[1]) * 0.8 && Math.abs(z - k.stomion[2]) < 0.003;
    if (inMouth && x > k.stomion[0] - 0.07 * b.spec.H) mouth.push({ y, l });
  }
  expect(cheek.length).toBeGreaterThan(0);
  const light = cheek.reduce((s, l) => s + l, 0) / cheek.length;
  // (In tenths of the half mouth, of which the inner eight are looked at.)
  const wide = mouth.filter((q) => q.l < light * 0.6);
  const [from, to] = [Math.abs(k.endocanthion[1]), Math.abs(k.exocanthion[1])];
  const dark = new Set(
    lid.filter((q) => q.l < light * 0.5).map((q) => Math.floor(((q.y - from) / (to - from)) * 12)),
  );
  return {
    lids: [...dark].filter((n) => n >= 0 && n < 12).length,
    mouth: new Set(wide.map((q) => Math.floor(q.y / (Math.abs(k.cheilion[1]) / 10)))).size,
  };
}

describe('busts at LOD1', () => {
  it.each(['human', 'elf', 'goblin', 'orc'] as const)(
    '%s: a dark line across the mouth and over the eyes',
    (name) => {
      const { asset, bust } = BUSTS[name];
      const near = built(asset, 1);
      const seen = lines(near, bust);
      expect(seen.lids).toBeGreaterThanOrEqual(6);
      expect(seen.mouth).toBeGreaterThanOrEqual(5);
    },
    BUILD,
  );

  it.each([
    ['elf', ELF],
    ['goblin', GOBLIN],
    ['orc', ORC],
  ] as const)(
    '%s: the ears are leaves, not stumps',
    (name, { SK, GRAFT }) => {
      const { asset, bust } = BUSTS[name];
      expectEarOutline(part(built(asset, 1), 'head'), bust, SK, GRAFT);
    },
    BUILD,
  );
});
