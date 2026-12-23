// The far bear beside the near one: the same colours place by place, and legs that narrow above the wrist
// and the heel and stay over the ground.

import { describe, expect, it } from 'bun:test';
import { dmath, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { cardsPer, faceCover } from '../_lib/creature/coat-fixtures.ts';
import { farIris, farMouth } from '../_lib/creature/face-fixtures.ts';
import { lodDrift } from '../_lib/creature/lod-drift.ts';
import { rayHit } from '../_lib/finish/field.ts';
import { brown_bear } from './brown_bear.ts';
import { BEAR } from './spec.ts';

const SLOW = 120_000;

describe('the bear at the LOD switch', () => {
  it(
    'keeps its colours, light and dark, place by place, at LOD1 and LOD2',
    () => {
      const far = lodDrift(brown_bear, 2);
      expect(far.squares).toBeGreaterThan(120);
      expect(far.mean).toBeLessThan(2.15);
      expect(lodDrift(brown_bear, 1).mean).toBeLessThan(1.05);
    },
    SLOW,
  );

  it('has its feet on the ground, not 3 cm of a leg under it', () => {
    const body = new Map(worldMeshes(compiled(brown_bear, 2).parts)).get('body');
    let low = 1;
    for (let i = 2; body && i < body.positions.length; i += 3)
      low = Math.min(low, body.positions[i] ?? 1);
    expect(low).toBeGreaterThan(-0.002);
  });
});

describe('its face from afar', () => {
  it('is furred at LOD1 (three fifths of its skin under cards before: bald)', () => {
    expect(faceCover(brown_bear, 1)).toBeGreaterThan(1.1);
  });

  it('has a mouth and an eye with an iris at LOD2 (neither before)', () => {
    expect(farMouth(brown_bear)).toBe(1);
    expect(farIris(brown_bear, BEAR.colours.iris)).toBeGreaterThan(20);
  });
});

describe('its coat up close', () => {
  it(
    'stands dense on flank and shoulder: 4,000 cards a m² (1,800 before, in tufts)',
    () => {
      const flank = cardsPer(
        brown_bear,
        (p) => p[0] > -0.6 && p[0] < 0.7 && p[2] > 0.66 && p[2] < 0.99 && Math.abs(p[1]) > 0.02,
      );
      expect(flank).toBeGreaterThan(3600);
    },
    SLOW,
  );

  it(
    'has no slit over the shoulder blade (12 mm deep before, two locks sticking out of it)',
    () => {
      const hide = new Map(worldMeshes(compiled(brown_bear, 0).parts)).get('body');
      let worst = 0;
      for (let x = 0.6; x < 0.8; x += 0.02) {
        // The hide's outline across the back, from the trunk's axis, a degree and a half apart.
        const r = Array.from({ length: 36 }, (_, i) => {
          const a = ((25 + i * 1.5) * Math.PI) / 180;
          const [y, z] = [dmath.cos(a), dmath.sin(a)];
          const hit = hide && rayHit(hide, [x, y * 1.5, 0.75 + z * 1.5], [0, -y, -z]);
          return hit ? dmath.hypot(hit[1], hit[2] - 0.75) : 0;
        });
        for (let i = 5; i + 5 < r.length; i++) {
          const rim = Math.min(Math.max(...r.slice(i - 5, i)), Math.max(...r.slice(i + 1, i + 6)));
          worst = Math.max(worst, rim - (r[i] ?? 0));
        }
      }
      expect(worst).toBeLessThan(0.006);
    },
    SLOW,
  );
});
