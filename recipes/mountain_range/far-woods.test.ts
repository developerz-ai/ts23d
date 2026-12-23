// The far woods lie on ground a wood can stand on. Failure first: a mat at the left edge climbed the wall as a
// green pyramid, with the rock coming through its top.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rayHit } from '../_lib/finish/field.ts';
import { mountain_range, mountain_range_b, mountain_range_c } from './mountain_range.ts';

/** Half the width over which the ground's slope is taken, m: a crown's own. */
const D = 30;
/** Over the ground by this much is a crown and not the foot of a wood's edge, m. */
const CROWN = 6;

describe('the far woods', () => {
  for (const a of [mountain_range, mountain_range_b, mountain_range_c])
    it(`${a.name}: no crown stands on a wall (1.29 on the first tile)`, () => {
      const mesh = (name: string): Mesh => {
        const m = compiled(a, 2).parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        return m;
      };
      const [wood, land] = [mesh('forest'), mesh('terrain')];
      const ground = (x: number, y: number): number | undefined =>
        rayHit(land, [x, y, 5000], [0, 0, -1])?.[2];
      let [crowns, worst] = [0, 0];
      for (let i = 0; i < wood.positions.length; i += 3) {
        const [x, y, z] = [0, 1, 2].map((k) => wood.positions[i + k] ?? 0) as [
          number,
          number,
          number,
        ];
        const at = ground(x, y);
        const round = [ground(x + D, y), ground(x - D, y), ground(x, y + D), ground(x, y - D)];
        if (at === undefined || z - at < CROWN || round.includes(undefined)) continue;
        const [e = 0, w = 0, n = 0, s = 0] = round;
        crowns++;
        worst = Math.max(worst, dmath.hypot(e - w, n - s) / (2 * D));
      }
      expect(crowns).toBeGreaterThan(60);
      expect(worst).toBeLessThan(1.15);
    }, 120_000);
});
