// The Warden's plates show where he kneels. Failure first: a greave had four corners a face and mud
// alone on it, so its keel, which meets the ground every day, was as pale as the day it was moulded.
import { describe, expect, it } from 'bun:test';
import { box, createRng, cross, length, type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rts_soldier } from './rts_soldier.ts';
import { rubbed } from './rubs.ts';

const luma = (m: Mesh, v: number): number =>
  0.2126 * (m.colors[v * 3] ?? 0) +
  0.7152 * (m.colors[v * 3 + 1] ?? 0) +
  0.0722 * (m.colors[v * 3 + 2] ?? 0);

describe('rts_soldier scuffs', () => {
  it('both greaves are bare down the keel, darker than the plate beside it', () => {
    for (const p of compiled(rts_soldier, 0).parts) {
      if (!p.name.startsWith('greave_') || !p.mesh) continue;
      const m = p.mesh;
      const shades = Array.from({ length: m.positions.length / 3 }, (_, v) => luma(m, v)).sort(
        (a, b) => a - b,
      );
      const middle = shades[Math.floor(shades.length * 0.8)] ?? 0;
      expect(shades.filter((s) => s < 0.5 * middle).length).toBeGreaterThan(8);
    }
  });
});

it('the team plates are chipped along their edges, their middles whole', () => {
  // Failure first: chips by noise on a coarse cap were three pale patches as large as a hand.
  for (const p of compiled(rts_soldier, 0).parts) {
    if (!/^pauldron_[lr]$|^pack_flap$/.test(p.name) || !p.mesh) continue;
    const m = p.mesh;
    const at = (v: number): Vec3 => [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    let [chips, large] = [0, 0];
    const wide: number[] = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const [i, j, k] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
      const area = length(cross(sub(at(j), at(i)), sub(at(k), at(i)))) / 2;
      if (area > 2e-4) for (const v of [i, j, k]) wide.push(luma(m, v));
      else chips++;
      large += area;
    }
    wide.sort((a, b) => a - b);
    const middle = wide[Math.floor(wide.length / 2)] ?? 0;
    expect([p.name, large > 0.01, chips > 40]).toEqual([p.name, true, true]);
    // Nine tenths of the plate's own faces wear its paint, not bone.
    const high = wide[Math.floor(wide.length * 0.9)] ?? 0;
    expect([p.name, high < 1.35 * middle]).toEqual([p.name, true]);
  }
});

describe('rubbed', () => {
  const cube = box({ size: [1, 1, 1], color: [1, 1, 1] });
  const worn = rubbed(cube, createRng(3), {
    use: (_p, along) => (Math.abs(along[2]) > 0.9 ? 1 : 0),
    color: [0, 0, 0],
    depth: 0.1,
    step: 0.1,
  });

  it('lays its strips flat on the faces, inside them, turned outwards', () => {
    const first = cube.positions.length / 3;
    expect(worn.positions.length / 3).toBeGreaterThan(first + 20);
    for (let v = first; v < worn.positions.length / 3; v++) {
      const [x = 0, y = 0] = [worn.positions[v * 3], worn.positions[v * 3 + 1]];
      const off = Math.max(Math.abs(x), Math.abs(y)) - 0.5;
      expect(off).toBeGreaterThan(0);
      expect(off).toBeLessThan(0.002);
      // Upright edges only, and no further than the depth from one.
      expect(Math.min(Math.abs(x), Math.abs(y))).toBeGreaterThan(0.39);
    }
    for (let t = cube.indices.length; t < worn.indices.length; t += 3) {
      const p = [0, 1, 2].map((k) => {
        const i = (worn.indices[t + k] ?? 0) * 3;
        return [0, 1, 2].map((c) => worn.positions[i + c] ?? 0);
      });
      const [a = [], b = [], c = []] = p;
      const e = (q: number[], k: number): number => (q[k] ?? 0) - (a[k] ?? 0);
      const nx = e(b, 1) * e(c, 2) - e(b, 2) * e(c, 1);
      const ny = e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2);
      expect(nx * (a[0] ?? 0) + ny * (a[1] ?? 0)).toBeGreaterThan(0);
    }
  });

  it('leaves the mesh alone where nothing is used', () => {
    const none = rubbed(cube, createRng(3), {
      use: () => 0,
      color: [0, 0, 0],
      depth: 0.1,
      step: 0.1,
    });
    expect(none).toBe(cube);
  });
});
