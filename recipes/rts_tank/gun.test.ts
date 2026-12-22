// The Brinehound's gun front and hubs, measured. Failure first: the mantlet was a plain drum set
// on the turret's nose with not one bolt on it, and the brass hubs stood 10 cm out of the wheels.

import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  compile,
  cylinder,
  dmath,
  type Lod,
  type Mesh,
  massProperties,
  merge,
  type Vec3,
} from '@developerz.ai/ts23d';
import { gun, housing, ROTOR_HALF, ROTOR_R } from './gun.ts';
import { rts_tank } from './rts_tank.ts';
import { TRACK_W } from './running.ts';

const points = (m: Mesh): Vec3[] =>
  Array.from(
    { length: m.positions.length / 3 },
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );

/** How often the radius about the bore turns between widening and narrowing, breech to muzzle. */
function steps(m: Mesh, from: number): number {
  const cells = new Map<number, number>();
  for (const [x, y, z] of points(m)) {
    if (x < from) continue;
    const k = Math.round(x / 0.02);
    cells.set(k, Math.max(cells.get(k) ?? 0, dmath.hypot(y, z)));
  }
  const radii = [...cells].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  let turns = 0;
  let way = 0;
  for (let i = 1; i < radii.length; i++) {
    const d = (radii[i] ?? 0) - (radii[i - 1] ?? 0);
    if (Math.abs(d) < 0.008) continue;
    const now = d > 0 ? 1 : -1;
    if (now !== way) turns++;
    way = now;
  }
  return turns;
}

describe('gun front', () => {
  it('a plain drum and tube has no steps to read as a flange, a sleeve and a brake', () => {
    const color: Vec3 = [1, 1, 1];
    const drum = merge([
      cylinder({ radius: 0.26, length: 0.34, segments: 20, axis: 'x', at: [0.17, 0, 0], color }),
      cylinder({ radius: 0.08, length: 1.8, segments: 20, axis: 'x', at: [1.2, 0, 0], color }),
    ]);
    expect(steps(drum, 0.3)).toBeLessThan(3);
  });

  it('flange, sleeve, gland and brake each step the outline', () => {
    expect(steps(gun(0), 0.5)).toBeGreaterThanOrEqual(6);
    expect(steps(gun(1), 0.5)).toBeGreaterThanOrEqual(4);
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: the rotor turns clear of its bed at any elevation`, () => {
      const rotor = Math.max(
        ...points(gun(lod)).flatMap(([x, , z]) => (x < 0 ? [dmath.hypot(x, z)] : [])),
      );
      expect(rotor).toBeLessThanOrEqual(ROTOR_R + 1e-6);
      // Edge by edge, not corner by corner: a chord between two far corners can still cut in.
      const bed = housing(lod);
      const at = points(bed);
      let near = Infinity;
      for (let t = 0; t < bed.indices.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const [a, b] = [k, (k + 1) % 3].map((e) => at[bed.indices[t + e] ?? 0]) as [Vec3, Vec3];
          for (let f = 0; f <= 1; f += 0.125) {
            const [x, y, z] = [0, 1, 2].map((c) => (a[c] ?? 0) + ((b[c] ?? 0) - (a[c] ?? 0)) * f);
            if (Math.abs(y ?? 0) < ROTOR_HALF) near = Math.min(near, dmath.hypot(x ?? 0, z ?? 0));
          }
        }
      expect(near).toBeGreaterThan(ROTOR_R + 0.01);
    });
});

describe('team plates', () => {
  it('weigh as steel, whatever strip their paint is on', () => {
    // On the armour paint, a project strip, they fell to that kind's default: the weight of water.
    const { parts } = massProperties(compile(rts_tank, { lod: 0 }));
    const plates = parts.filter((p) => /^(deck_panel|turret_roof|fender_mark_[lr])$/.test(p.name));
    expect(plates.length).toBe(4);
    for (const p of plates) expect([p.name, p.mass / p.volume > 7000]).toEqual([p.name, true]);
  });
});

describe('hubs', () => {
  /** Furthest any wheel of the left side reaches outboard past its own centre. */
  const reach = (lod: Lod): number =>
    Math.max(
      ...compile(rts_tank, { lod }).parts.flatMap((p) =>
        /^(wheel|idler)_l/.test(p.name) && p.mesh ? [boundsOf(p.mesh).max[1]] : [],
      ),
    );
  it('sit inside the tyre: nothing stands out of a wheel past its face', () => {
    expect(reach(0)).toBeLessThanOrEqual((TRACK_W * 0.8) / 2 + 1e-6);
  });
});
