// The Brinehound's gun front and hubs, measured. Failure first: the mantlet was a plain drum set
// on the turret's nose with not one bolt on it, and the brass hubs stood 10 cm out of the wheels.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  cylinder,
  dmath,
  type Mesh,
  massProperties,
  merge,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cross } from '../_lib/hull/bands.ts';
import { gun, housing, ROTOR_HALF, ROTOR_R } from './gun.ts';
import { rts_tank } from './rts_tank.ts';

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

describe('gun mount', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: the flange is closed behind, against the snout`, () => {
      // Its back rim stood open at LOD1: from behind one looked into the sleeve. Corners are not
      // enough: all round, from the snout out to the rim, a face must look back.
      const m = gun(lod);
      const at = points(m);
      const back: [Vec3, Vec3, Vec3][] = [];
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at[m.indices[t + k] ?? 0]) as [Vec3, Vec3, Vec3];
        if ([a, b, c].every(([x]) => Math.abs(x - 0.545) < 1e-4) && cross(a, b, c)[0] < 0)
          back.push([a, b, c]);
      }
      const covered = (p: Vec3): boolean =>
        back.some(([a, b, c]) =>
          [cross(a, b, p), cross(b, c, p), cross(c, a, p)].every((n) => n[0] <= 1e-9),
        );
      const open: string[] = [];
      // The coarse rim has eight sides, 19.6 cm to a flat.
      for (const r of [0.16, 0.175, 0.19])
        for (let deg = 3; deg < 360; deg += 7) {
          const a = (deg * Math.PI) / 180;
          if (!covered([0.545, r * dmath.cos(a), r * dmath.sin(a)])) open.push(`${r} m, ${deg}°`);
        }
      expect(open).toEqual([]);
    });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: a trunnion at each end of the rotor runs into its shoulder`, () => {
      const ends = points(gun(lod)).flatMap(([x, y, z]) =>
        x < 0.1 && dmath.hypot(x, z) < 0.1 ? [y] : [],
      );
      // The shoulders start 1.5 cm outside the rotor.
      expect(Math.max(...ends)).toBeGreaterThan(ROTOR_HALF + 0.015);
      expect(Math.min(...ends)).toBeLessThan(-ROTOR_HALF - 0.015);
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

describe('wheel discs', () => {
  it('face out on both sides of the tank: dish outboard, cone inboard', () => {
    const wheels = compile(rts_tank, { lod: 0 }).parts.filter((p) =>
      /^(wheel|idler)_/.test(p.name),
    );
    for (const p of wheels) {
      if (!p.mesh) throw new Error(`${p.name} is empty`);
      const at = points(p.mesh);
      let [seen, inward] = [0, 0];
      for (let t = 0; t < p.mesh.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at[p.mesh?.indices[t + k] ?? 0]) as [
          Vec3,
          Vec3,
          Vec3,
        ];
        const n = cross(a, b, c);
        const mid = [0, 1, 2].map((k) => ((a[k] ?? 0) + (b[k] ?? 0) + (c[k] ?? 0)) / 3);
        const [x = 0, y = 0, z = 0] = mid;
        // What closes the wheel to either side, inside the tyre; not the axle's end in its middle.
        if (dmath.hypot(x, z) > 0.2 || Math.abs(y) < 0.05 || Math.abs(n[1]) < 0.5 * dmath.norm(n))
          continue;
        seen++;
        if (n[1] * y < 0) inward++;
      }
      expect(seen).toBeGreaterThan(40);
      expect([p.name, inward]).toEqual([p.name, 0]);
    }
  }, 60_000);
});

describe('hubs', () => {
  it('sit inside the tyre: nothing stands out of a wheel past its own face', () => {
    const wheels = compile(rts_tank, { lod: 0 }).parts.filter((p) =>
      /^(wheel|idler)_/.test(p.name),
    );
    expect(wheels.length).toBe(12);
    for (const p of wheels) {
      if (!p.mesh) throw new Error(`${p.name} is empty`);
      const out = p.name.includes('_l') ? 1 : -1;
      const all = points(p.mesh);
      const rim = Math.max(...all.map(([x, , z]) => dmath.hypot(x, z)));
      const face = (of: Vec3[]): number => Math.max(...of.map(([, y]) => y * out));
      const tyre = face(all.filter(([x, , z]) => dmath.hypot(x, z) > rim * 0.9));
      expect([p.name, face(all) <= tyre + 1e-6]).toEqual([p.name, true]);
    }
  }, 60_000);
});
