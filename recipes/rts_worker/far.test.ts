// What tells the Delver far away: lit goggles on the hat, hair and moustache, the pick's gem, the canvas
// roll, long gloves, belt and knee pads. Failure first: he had none of them, a red cone over a blank
// face, and the tops of his thighs stood out through the coat's hips.

import { describe, expect, it } from 'bun:test';
import { dmath, dot, normalize, sub, type Vec3 } from '@developerz.ai/ts23d';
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

  it('lights his thighs by the faces they have, not by the wider ones they had', () => {
    for (const k of ['l', 'r']) {
      const leg = mesh(`thigh_${k}`);
      if (!leg) throw new Error('no thigh');
      const at = (a: ArrayLike<number>, v: number): Vec3 => [
        a[v * 3] ?? 0,
        a[v * 3 + 1] ?? 0,
        a[v * 3 + 2] ?? 0,
      ];
      // Up the leg from each corner of its foot to the nearest one of its top: light runs along a
      // straight side, so the normals at both ends stand square to it.
      const rim = (top: boolean): number[] =>
        [...new Set(leg.indices)].filter((v) => at(leg.positions, v)[2] > 0.7 === top);
      let worst = 0;
      for (const v of rim(true)) {
        const p = at(leg.positions, v);
        const n = at(leg.normals, v);
        const [foot] = rim(false)
          .map((f) => ({ f, side: dot(at(leg.normals, f), n) }))
          .sort((a, b) => b.side - a.side);
        if (!foot) throw new Error('no foot');
        const up = normalize(sub(p, at(leg.positions, foot.f)));
        worst = Math.max(worst, Math.abs(dot(up, n)));
      }
      expect(worst).toBeLessThan(0.02);
    }
  });
});
