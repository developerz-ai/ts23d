// A coat's skirt hangs, it is not a cone. Failure first: the lofted bell the Delver used to wear, with
// its two sine waves of "fold", swings under a centimetre round the hem.

import { describe, expect, it } from 'bun:test';
import { dmath, type Lod, type Mesh } from '@developerz.ai/ts23d';
import { COAT, torso } from './body.ts';
import { clearance } from './clearance.ts';
import { limb, st } from './limb.ts';
import { drape, skirt } from './skirt.ts';
import { CLOTH } from './style.ts';

const coat = (lod: Lod): Mesh =>
  skirt({ lod, on: torso(lod, 'coat', CLOTH).on, ...COAT, color: CLOTH });

/** Points of the outside at a height, as [angle, radius], in order round the body. */
function ring(m: Mesh, z0: number, z1: number): [number, number][] {
  const out: [number, number][] = [];
  for (let v = 0; v < m.positions.length; v += 3) {
    const [x, y, z] = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    const r = dmath.hypot(x, y);
    // The outside alone: its normal points away from the body.
    const away = ((m.normals[v] ?? 0) * x + (m.normals[v + 1] ?? 0) * y) / (r || 1);
    if (z >= z0 && z <= z1 && away > 0.3) out.push([dmath.atan2(y, x), r]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** How far the cloth swings in and out within each half radian (m), the median round the body. */
function swing(m: Mesh, z0: number, z1: number): number {
  const all = ring(m, z0, z1);
  const near = all.map(([a]) => {
    const rs = all.flatMap(([b, r]) => (Math.abs(a - b) < 0.25 ? [r] : []));
    return Math.max(...rs) - Math.min(...rs);
  });
  return near.sort((a, b) => a - b)[Math.floor(near.length / 2)] ?? 0;
}

describe('skirt', () => {
  it('sees the old bell: a cone with a ripple', () => {
    const bell = limb({
      lod: 0,
      segments: 20,
      color: CLOTH,
      stations: [
        st([0, 0, 0.72], 0.182, 0.18, 0.232, { sq: 0.15, fold: 0.045 }),
        st([0, 0, 1.0], 0.13, 0.12, 0.162, { sq: 0.25 }),
      ],
    });
    expect(swing(bell, 0.71, 0.73)).toBeLessThan(0.02);
  });

  it('falls in folds that deepen from the belt to the hem', () => {
    const m = coat(0);
    expect(swing(m, 0.7, 0.75)).toBeGreaterThan(0.025);
    expect(swing(m, 0.97, 1.01)).toBeLessThan(0.02);
  });

  it('has an uneven hem at both near LODs', () => {
    for (const lod of [0, 1] as const) {
      const low = ring(coat(lod), 0.6, 0.76).map(([a]) => a);
      expect(low.length).toBeGreaterThan(10);
      const m = coat(lod);
      const hem = Array.from({ length: 8 }, (_, k) => {
        let z = 9;
        for (let v = 0; v < m.positions.length; v += 3) {
          const a = dmath.atan2(m.positions[v + 1] ?? 0, m.positions[v] ?? 0);
          if (Math.floor(((a + Math.PI) / (2 * Math.PI)) * 8) === k)
            z = Math.min(z, m.positions[v + 2] ?? 0);
        }
        return z;
      });
      // A piece of the round with no cloth in it would pass for a hem 9 m up.
      expect(Math.max(...hem)).toBeLessThan(0.9);
      expect(Math.max(...hem) - Math.min(...hem)).toBeGreaterThan(0.01);
    }
  });

  it('an apron laid on it stays outside it, fold for fold, at both near LODs', () => {
    for (const lod of [0, 1] as const) {
      const flap = (lift: number): Mesh =>
        drape({
          lod,
          on: torso(lod, 'coat', CLOTH).on,
          ...COAT,
          round: [0.1, 0.7],
          down: [0.02, 0.9],
          lift,
          rows: 5,
          cols: 7,
          color: CLOTH,
        });
      // (The Delver's own flaps, stiffer and with fewer folds: rts_worker.test.ts.)
      const { least, looked } = clearance(flap(0.016), [coat(lod)], 0.97);
      expect(looked).toBeGreaterThan(500);
      expect(least).toBeGreaterThan(0);
      // Laid lower than the coat itself, it is inside.
      expect(clearance(flap(-0.003), [coat(lod)], 0.97).least).toBeLessThan(0);
    }
  });

  it('a tall face is looked at up to the height asked for, wherever its middle is', () => {
    // Failure first: its middle is over that height, and its lower edge, inside the coat, was let pass.
    const face = {
      positions: new Float32Array([0.1, -0.05, 0.8, 0.1, 0.05, 0.8, 0.1, 0, 2]),
      normals: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]),
      uvs: new Float32Array(6),
      colors: new Float32Array(9),
      indices: new Uint32Array([0, 1, 2]),
    };
    expect(clearance(face, [coat(1)], 0.97).least).toBeLessThan(0);
    // What stands over it is bare of coat, and does not count.
    const flap = { ...face, positions: face.positions.map((v, i) => (i % 3 === 0 ? 0.5 : v)) };
    expect(clearance(flap, [coat(1)], 0.97).least).toBeGreaterThan(0.1);
  });
});
