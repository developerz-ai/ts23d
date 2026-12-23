// A scar lies on the bark of whatever bole it is given, and faces out of it. Failure first: over the top of the
// piece of bole it was handed, it fell back to a circle of its own and stood off the bark, or in it.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { barkTube } from './bark.ts';
import { scar } from './scar.ts';

/** A straight bole, 1 m through, from the ground to `top`. */
const bole = (top: number): Mesh =>
  barkTube({
    path: [0, 0.5, 1].map((t) => [0, 0, t * top] as const),
    radii: [0.5, 0.5, 0.5],
    sides: 24,
    strip: 'bark_oak',
    color: () => [1, 1, 1],
    caps: 'none',
  });
/** Told a slimmer bole than there is: only a ray finds the bark. */
const wound = { yaw: 0.7, z: 1.7, half: [0.2, 0.4], radius: 0.4 } as const;
/** How far each corner stands off the axis, m, and how its normal looks out from it. */
const corners = (m: Mesh): { off: number; out: number; z: number }[] =>
  Array.from({ length: m.positions.length / 3 }, (_, v) => {
    const at = (a: Float32Array, c: number): number => a[v * 3 + c] ?? 0;
    const off = dmath.hypot(at(m.positions, 0), at(m.positions, 1));
    const out =
      (at(m.positions, 0) * at(m.normals, 0) + at(m.positions, 1) * at(m.normals, 1)) / off;
    return { off, out, z: at(m.positions, 2) };
  });

describe('scar', () => {
  it('is laid on the bark, all of it, and looks out', () => {
    const all = corners(scar(bole(4), wound));
    for (const { off, out } of all) {
      // A flat side of the bole lies up to 4 mm inside its circle; the roll stands 4 cm over it.
      expect(off).toBeWithin(0.48, 0.545);
      expect(out).toBeGreaterThan(0.3);
    }
    const zs = all.map((c) => c.z);
    expect(Math.min(...zs)).toBeWithin(1.28, 1.34);
    expect(Math.max(...zs)).toBeWithin(2.06, 2.12);
  });

  it('bleeds resin below its lower lip only where asked to', () => {
    const lowest = (resin: boolean): number =>
      Math.min(...corners(scar(bole(4), { ...wound, resin })).map((c) => c.z));
    expect(lowest(true)).toBeLessThan(lowest(false) - 0.4);
  });
});
