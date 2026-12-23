// What one garment covers stays covered from afar (D1420): coarse cloth cuts the corners of the body, and
// the garment under it came through as flecks of another colour.

import { expect, test } from 'bun:test';
import { ELF_BUST } from '../../../elf_head/build.ts';
import { ELF_OUTFIT } from '../../../elf_head/outfit.ts';
import { CHARACTERS } from '../../../face_demo/characters.ts';
import { GOBLIN_BUST } from '../../../goblin_head/build.ts';
import { GOBLIN_OUTFIT } from '../../../goblin_head/outfit.ts';
import { HUMAN_BUST } from '../../../human_head/build.ts';
import { HERO_OUTFIT } from '../../../human_head/outfit.ts';
import { mul } from '../kit.ts';
import { type Dressed, dressedBusts, reach } from './dressed.ts';
import { deg } from './tailor.ts';

const [ROUND, DOWN] = [150, 60];
const angle = (i: number): number => -180 + (360 / ROUND) * i;
const way = (j: number): number => 0.14 + (0.82 / (DOWN - 1)) * j;

/** Cloth this close under what is seen, metres, was meant to lie over it. */
const CLOSE = 0.012;

/** Whether the first garment is what is seen at a place of the body, looked at from outside; at LOD2
 *  only where another lies close under it (a patch or a strap that is left out there hides nothing). */
function lowest(b: Dressed, lod: 1 | 2): (i: number, j: number) => boolean {
  const worn = b.pieces(lod);
  const known = new Map<number, boolean>();
  return (i, j) => {
    const k = j * ROUND + ((i + ROUND) % ROUND);
    const old = known.get(k);
    if (old !== undefined) return old;
    const [a, t] = [deg(angle(k % ROUND)), way(j)];
    const from = b.form.off(a, t, 0.08);
    const n = mul(b.form.normal(a, t), -1);
    const [first = 1, ...others] = worn.map((p) => reach(p.mesh, from, n));
    const seen =
      first < 0.12 &&
      others.every((d) => d > first) &&
      (lod === 1 || others.some((d) => d < first + CLOSE));
    known.set(k, seen);
    return seen;
  };
}

test('D1420: no garment comes through the one over it at LOD2', () => {
  const busts = dressedBusts(
    [
      ['human_head', HUMAN_BUST, HERO_OUTFIT],
      ['elf_head', ELF_BUST, ELF_OUTFIT],
      ['goblin_head', GOBLIN_BUST, GOBLIN_OUTFIT],
    ],
    CHARACTERS,
  );
  const through = busts.flatMap((b) => {
    const [near, far] = [lowest(b, 1), lowest(b, 2)];
    const out: string[] = [];
    for (let j = 2; j < DOWN - 2; j++)
      for (let i = 0; i < ROUND; i++) {
        if (!far(i, j)) continue;
        // (Its own edge may lie a step off: only places well inside what covers it count.)
        const beside = [-2, 0, 2].some((dj) =>
          [-4, -2, 0, 2, 4].some((di) => near(i + di, j + dj)),
        );
        if (!beside) out.push(`${b.name} ${angle(i).toFixed(0)}°/${way(j).toFixed(2)}`);
      }
    return out;
  });
  expect(through).toEqual([]);
}, 600_000);
