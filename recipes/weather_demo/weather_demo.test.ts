// The far door's rust blocks share one plane 1 mm off the leaf, so they must tile it: no two
// overlap (an overlap z-fights) and none hangs off the leaf. Failure first: the bands overlapped
// each other and the lowest hinge's 42 cm run, which started 17 cm below the door's foot.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { drawnOut } from '../_lib/surface/drawn.ts';
import { farRust, weather_demo } from './weather_demo.ts';

type Rect = { y0: number; y1: number; z0: number; z1: number };

describe('weather_demo far rust', () => {
  const rects = farRust((y, z, w, h): Rect => ({ y0: y - w / 2, y1: y + w / 2, z0: z, z1: z + h }));
  it('stays on the 0.91 × 2.03 m leaf', () => {
    for (const r of rects) {
      expect(r.z0).toBeGreaterThanOrEqual(0);
      expect(r.z1).toBeLessThanOrEqual(2.03);
      expect(r.y0).toBeGreaterThanOrEqual(-0.455 - 1e-9);
      expect(r.y1).toBeLessThanOrEqual(0.455 + 1e-9);
    }
  });
  it('no two blocks overlap', () => {
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]];
        if (!a || !b) continue;
        const dy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        const dz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
        expect({ i, j, overlap: dy > 1e-9 && dz > 1e-9 }).toEqual({ i, j, overlap: false });
      }
  });
  it('each hinge run ends at its hinge', () => {
    const tops = rects.filter((r) => r.y1 - r.y0 < 0.2).map((r) => r.z1);
    expect(tops).toEqual([0.25, 1.0, 1.75]);
  });
});

// `iron`, one band over a leaf of two metres, had its plates' notches drawn out into a curtain's pleats at
// the top and the bottom of both doors.
describe('weather_demo doors', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: no leaf or frame wears a strip with marks of its own drawn out`, () => {
      const doors = compiled(weather_demo, lod).parts.filter((p) =>
        /^door_(new|old)_(leaf|frame)$/.test(p.name),
      );
      expect(doors.length).toBe(4);
      for (const { name, mesh } of doors)
        if (mesh) expect([name, drawnOut(mesh, ['iron']).area]).toEqual([name, 0]);
    });
});

// LOD2's rust and moss were blocks of one colour, ruled along every edge. How a stain fades is tested with
// the stains (../_lib/finish/stains.test.ts); here, that the far door and wall wear those.
describe('weather_demo far stains', () => {
  it('the rust on the old door is nowhere one flat colour', () => {
    const leaf = compiled(weather_demo, 2).parts.find((p) => p.name === 'door_old_leaf')?.mesh;
    if (!leaf) throw new Error('no old door');
    const flat = new Set<string>();
    let faded = 0;
    for (let t = 0; t < leaf.indices.length; t += 3) {
      const [a = '', b, c] = [0, 1, 2].map((k) => {
        const v = (leaf.indices[t + k] ?? 0) * 3;
        return Array.from(leaf.colors.slice(v, v + 3), (x) => x.toFixed(2)).join(' ');
      });
      if (a === b && b === c) flat.add(a);
      else faded++;
    }
    // The paint alone.
    expect([flat.size, faded > 10]).toEqual([1, true]);
  });
});

/** Colour of the +X face of `m` at (`y`, `z`), its middle and foot at 0, or undefined off it. */
function faceColor(m: Mesh, y: number, z: number): number[] | undefined {
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    if (ids.some((v) => (m.normals[v * 3] ?? 0) < 0.99)) continue;
    const [a = [], b = [], c = []] = ids.map((v) => [
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ]);
    const cross = (p: number[], q: number[], r: number[]): number =>
      ((q[0] ?? 0) - (p[0] ?? 0)) * ((r[1] ?? 0) - (p[1] ?? 0)) -
      ((q[1] ?? 0) - (p[1] ?? 0)) * ((r[0] ?? 0) - (p[0] ?? 0));
    const all = cross(a, b, c);
    const w = [cross([y, z], b, c) / all, cross(a, [y, z], c) / all, cross(a, b, [y, z]) / all];
    if (Math.min(...w) < -1e-6) continue;
    return [0, 1, 2].map((k) =>
      ids.reduce((sum, v, i) => sum + (m.colors[v * 3 + k] ?? 0) * (w[i] ?? 0), 0),
    );
  }
  return undefined;
}

// Rust under an anchor came and went row by row: halved edges leave diagonals of every length, and the
// colour climbed them like the rungs of a ladder. The door and the block wear an even grid now.
describe('weather_demo rust', () => {
  it('fades down from each anchor and never comes back', () => {
    const wall = compiled(weather_demo, 0).parts.find((p) => p.name === 'block_old_block')?.mesh;
    if (!wall) throw new Error('no old block');
    for (const y of [-0.22, 0.22]) {
      let back = 0;
      let last: number | undefined;
      for (let z = 0.44; z > 0.2; z -= 0.01) {
        const [r = 0, , b = 1] = faceColor(wall, y, z) ?? [];
        const red = r / b;
        if (last !== undefined) back += Math.max(0, red - last);
        last = red;
      }
      expect(last).toBeGreaterThan(0);
      expect(back).toBeLessThan(0.4);
    }
  });

  // On a grid of 15 cm hardly a vertex lay below a hinge: the rust went at LOD1 and came back at LOD2.
  it('stays on the old door from each LOD to the next', () => {
    const [near = 0, middle = 0, far = 0] = ([0, 1, 2] as const).map((lod) => {
      const m = compiled(weather_demo, lod).parts.find((p) => p.name === 'door_old_leaf')?.mesh;
      if (!m) throw new Error('no old door');
      let [rust, all] = [0, 0];
      for (let t = 0; t < m.indices.length; t += 3) {
        const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const [a = [], b = [], c = []] = ids.map((v) => m.positions.slice(v * 3, v * 3 + 3));
        const side = (p: ArrayLike<number>, k: number): number => (p[k] ?? 0) - (a[k] ?? 0);
        const area = dmath.hypot(
          side(b, 1) * side(c, 2) - side(b, 2) * side(c, 1),
          side(b, 2) * side(c, 0) - side(b, 0) * side(c, 2),
          side(b, 0) * side(c, 1) - side(b, 1) * side(c, 0),
        );
        const mean = (k: number): number =>
          ids.reduce((sum, v) => sum + (m.colors[v * 3 + k] ?? 0), 0);
        all += area;
        rust += area * Math.max(0, mean(0) / mean(1) - 1);
      }
      return rust / all;
    });
    expect(middle).toBeGreaterThan(0.7 * near);
    expect(middle).toBeGreaterThan(0.9 * far);
  });

  it('LOD2: the damp runs round the bevelled corners of the block', () => {
    const wall = compiled(weather_demo, 2).parts.find((p) => p.name === 'block_old_block')?.mesh;
    if (!wall) throw new Error('no old block');
    const green = new Set<string>();
    for (let v = 0; v < wall.positions.length / 3; v++) {
      const [nx = 0, ny = 0] = wall.normals.slice(v * 3, v * 3 + 2);
      const [r = 0, , b = 1] = wall.colors.slice(v * 3, v * 3 + 3);
      if (Math.abs(nx) > 0.6 && Math.abs(ny) > 0.6 && r / b > 1.8)
        green.add(`${Math.sign(nx)} ${Math.sign(ny)}`);
    }
    expect(green.size).toBe(4);
  });
});
