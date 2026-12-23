// The tail at LOD1, layer over layer: red skin, black valance, number plate. Failure first: the skin's corners
// came through the black in red flecks, and the black through the plate as a tear.
import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { frontAt } from '../../_lib/rts/clearance.ts';
import { rearBlackout, rearPlate } from './details.ts';
import { bodyPanels, quality } from './panels.ts';
import { bodySurface } from './shape.ts';

/** Seen from behind: the car turned end for end, so its tail is the front. */
const behind = (m: Mesh): Mesh => ({
  ...m,
  positions: m.positions.map((x, i) => (i % 3 === 0 ? -x : x)),
});

describe('roadster_v10 tail', () => {
  const S = bodySurface();
  for (const lod of [0, 1] as const) {
    const red = behind(
      bodyPanels(
        S,
        quality(lod, () => [1, 1, 1]),
      ).tailFascia,
    );
    const black = behind(rearBlackout(S, lod));
    const plate = behind(rearPlate(S, lod));

    it(`LOD${lod}: no red through the black`, () => {
      let [seen, through] = [0, 0];
      for (let y = 0.02; y < 0.7; y += 0.02)
        for (let z = 0.2; z < 0.45; z += 0.01) {
          const [b, r] = [frontAt(black, y, z), frontAt(red, y, z)];
          if (!Number.isFinite(b) || !Number.isFinite(r)) continue;
          seen++;
          if (r > b) through++;
        }
      expect(seen).toBeGreaterThan(100);
      expect([lod, through]).toEqual([lod, 0]);
    });

    it(`LOD${lod}: no black through the plate`, () => {
      let [seen, through] = [0, 0];
      const z0 = S.row(-2.32)(8.1)[2];
      for (let y = 0; y < 0.25; y += 0.02)
        for (let z = -0.05; z <= 0.05; z += 0.01) {
          const [p, b] = [frontAt(plate, y, z0 + z), frontAt(black, y, z0 + z)];
          if (!Number.isFinite(p)) continue;
          seen++;
          if (Number.isFinite(b) && b > p) through++;
        }
      expect(seen).toBeGreaterThan(50);
      expect([lod, through]).toEqual([lod, 0]);
    });
  }
});
