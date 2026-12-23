// The basket's straps carry its band. Failure first: they passed 4 to 5 mm outside it, so the whole rim
// stood on nothing but the perforated sheet.

import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { connectionsFar } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { BAND_R, BAND_Z, strap } from './bin-parts.ts';
import * as street from './street_furniture.ts';

describe('litter bin band', () => {
  it('is borne by the back of every strap where the strap passes its lower edge', () => {
    for (const [lod, sides] of [
      [0, 36],
      [1, 18],
    ] as const) {
      // Every strap meets the band's polygon as the first does, at 15°.
      const half = Math.PI / sides;
      const off = ((Math.PI / 12) % (2 * half)) - half;
      const band = (BAND_R * dmath.cos(half)) / dmath.cos(off);
      const { positions: p } = strap(lod);
      const back: number[] = [];
      for (let i = 0; i < p.length; i += 3)
        if (Math.abs((p[i + 2] ?? 0) - BAND_Z) < 0.012) back.push(p[i] ?? 0);
      expect(Math.min(...back) - band).toBeWithin(-0.0025, 0.0001);
    }
  });
});

describe('the set far off', () => {
  it('holds every piece it keeps', () => {
    for (const a of Object.values(street)) {
      const [near, ...far] = ([0, 1, 2] as const).map((lod) => compiled(a, lod));
      if (!near) throw new Error('no LOD0');
      for (const c of far) expect(connectionsFar([near, c]).map((f) => f.message)).toEqual([]);
    }
  });
});
