// What tells the Warden far away: greaves over dark trousers, bone forearms, a belt and straps on the
// pale cuirass, the lit cell on the carbine. Failure first: he was one pale slab, his shins ran from
// pale to dark on every face, and his sleeves were bare.

import { describe, expect, it } from 'bun:test';
import { triangleCount } from '@developerz.ai/ts23d';
import { farParts, lit, toneShare, value } from '../_lib/rts/far-fixtures.ts';
import { rts_soldier } from './rts_soldier.ts';

const mesh = farParts(rts_soldier);

describe('the far Warden', () => {
  it('wears greaves on dark trousers, edge to edge: no face runs from one to the other', () => {
    for (const k of ['l', 'r']) {
      const greave = toneShare(mesh(`shin_${k}`), (c) => value(c) > 0.4);
      const cloth = toneShare(mesh(`shin_${k}`), (c) => value(c) < 0.35);
      expect(greave).toBeGreaterThan(0.12);
      expect(cloth).toBeGreaterThan(0.4);
      expect(greave + cloth).toBeCloseTo(1);
    }
  });

  it('wears bone on both forearms', () => {
    for (const k of ['l', 'r'])
      expect(toneShare(mesh(`arm_${k}_fore`), (c) => value(c) > 0.4)).toBe(1);
  });

  it('keeps belt and straps, and the lit cell on the carbine', () => {
    for (const [part, faces] of [
      ['belt', 12],
      ['webbing', 8],
    ] as const) {
      const m = mesh(part);
      expect(m && triangleCount(m)).toBe(faces);
    }
    expect(toneShare(mesh('rifle_cell'), lit)).toBe(1);
  });
});
