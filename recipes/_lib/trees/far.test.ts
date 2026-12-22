// A far spray stands on the spot it is shaded for, whatever its size. Failure case first: sprays grown by
// a fifth stood a tenth of their length too far along.
import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import type { CrownLight, Mass } from './crown.ts';
import { farCrown } from './far.ts';

const masses: readonly Mass[] = [{ c: [1, 2, 8], r: [1.5, 1.4, 1.2] }];
const light: CrownLight = {
  sunny: [1, 1, 1],
  shady: [1, 1, 1],
  heart: [0, 0, 6],
  reach: [3, 3, 4],
};
const crown = (grow: number): Mesh =>
  farCrown(masses, light, { uv: (x, y) => [x, y], round: 3, grow }, createRng(4), [0, 0, 0]);

/** Middle of each card: four corners each. */
const middles = (m: Mesh): Vec3[] =>
  Array.from({ length: m.positions.length / 12 }, (_, k): Vec3 => {
    const mean = (c: number): number =>
      [0, 1, 2, 3].reduce((s, i) => s + (m.positions[(k * 4 + i) * 3 + c] ?? 0), 0) / 4;
    return [mean(0), mean(1), mean(2)];
  });

describe('far crown', () => {
  it('grows its sprays about their middles', () => {
    const [plain, grown] = [middles(crown(1)), middles(crown(1.2))];
    expect(plain.length).toBe(4);
    plain.forEach((p, k) => {
      for (const c of [0, 1, 2] as const) expect(grown[k]?.[c] ?? 0).toBeCloseTo(p[c], 5);
    });
  });
});
