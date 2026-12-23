// What tells the Delver far away: lit goggles on the hat, hair and moustache, the pick's gem, the canvas
// roll, long gloves, belt and knee pads. Failure first: he had none of them, a red cone over a blank
// face, and the tops of his thighs stood out through the coat's hips.

import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { reach } from '../_lib/rts/clearance.ts';
import { farParts, lit, toneShare, value } from '../_lib/rts/far-fixtures.ts';
import { rts_worker } from './rts_worker.ts';

const mesh = farParts(rts_worker);

describe('the far Delver', () => {
  it('has lit goggles, and a lit gem on the pick', () => {
    for (const part of ['goggles', 'tool_gem']) expect(toneShare(mesh(part), lit)).toBe(1);
  });

  it('has a moustache, and hair behind but not in front', () => {
    const hair = (part: string): number => toneShare(mesh(part), (c) => value(c) < 0.09);
    expect(hair('face')).toBe(1);
    expect(hair('head')).toBeGreaterThan(0.3);
    expect(hair('head')).toBeLessThan(0.75);
  });

  it('wears long gloves, belt and knee pads, and carries his roll', () => {
    for (const k of ['l', 'r'])
      expect(toneShare(mesh(`arm_${k}_fore`), (c) => value(c) < 0.15)).toBe(1);
    for (const part of ['belt', 'knee_pad_l', 'knee_pad_r', 'tarp_roll'])
      expect([part, mesh(part) !== undefined]).toEqual([part, true]);
  });

  it('keeps his thighs inside the coat', () => {
    const coat = mesh('torso');
    if (!coat) throw new Error('no coat');
    for (const k of ['l', 'r']) {
      const leg = mesh(`thigh_${k}`);
      let looked = 0;
      for (let t = 0; leg && t < leg.indices.length; t += 3)
        // Along the three edges of each face, under the coat's hem and up.
        for (const e of [0, 1, 2])
          for (let s = 0; s < 8; s++) {
            const [a, b] = [e, (e + 1) % 3].map((c) => (leg.indices[t + c] ?? 0) * 3);
            const p = [0, 1, 2].map((c) => {
              const from = leg.positions[(a ?? 0) + c] ?? 0;
              return from + (((leg.positions[(b ?? 0) + c] ?? 0) - from) * s) / 8;
            });
            const [x = 0, y = 0, z = 0] = p;
            if (z < 0.76) continue;
            looked++;
            expect(dmath.hypot(x, y)).toBeLessThan(reach([coat], [x, y, z]));
          }
      expect(looked).toBeGreaterThan(20);
    }
  });
});
