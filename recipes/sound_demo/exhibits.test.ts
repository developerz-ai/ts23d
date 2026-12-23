// Mud on the crate and scuffs on the door. Failure first: each was one rectangle of one colour, ruled along
// every edge, and the door's lay in the plane of its fields' sunk margins and flickered with them.

import { describe, expect, it } from 'bun:test';
import { type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { crateMesh, MUD_TOPS, muddied } from './crate.ts';
import { doorLeaf } from './door.ts';
import { sound_demo } from './sound_demo.ts';

const SIZE = [0.8, 0.6, 0.6] as const;

describe('crate mud', () => {
  const clean = crateMesh(0, SIZE);
  const m = muddied(clean, SIZE, 0);
  const from = clean.positions.length / 3;
  const at = (v: number): number[] => [0, 1, 2].map((k) => m.positions[v * 3 + k] ?? 0);

  it('lies 1 mm off the planks and climbs over the bottom batten, no two heights alike', () => {
    const tops = new Set<string>();
    for (let v = from; v < m.positions.length / 3; v++) {
      const [x = 0, y = 0, z = 0] = at(v);
      const off = Math.max(Math.abs(x) - (SIZE[0] / 2 - 0.02), Math.abs(y) - (SIZE[1] / 2 - 0.02));
      expect(off).toBeCloseTo(0.001, 6);
      if (MUD_TOPS.some((top) => Math.abs(z - top) < 1e-6)) tops.add(z.toFixed(3));
      expect(z).toBeGreaterThan(0.045);
    }
    expect(tops.size).toBe(MUD_TOPS.length);
  });

  it('ends in the colour of the planks', () => {
    const n = MUD_TOPS.length;
    const color = (v: number): number[] => [0, 1, 2].map((k) => m.colors[v * 3 + k] ?? 0);
    // Four sides of three rows each: foot, middle, rim.
    for (let side = 0; side < 4; side++)
      for (let c = 0; c < n; c++) {
        const [foot, rim] = [color(from + side * 3 * n + c), color(from + (side * 3 + 2) * n + c)];
        const plank = clean.colors.findIndex(
          (_, i) =>
            i % 3 === 0 && rim.every((k, q) => Math.abs((clean.colors[i + q] ?? 0) - k) < 1e-4),
        );
        expect(plank).toBeGreaterThanOrEqual(0);
        expect((foot[0] ?? 0) / (rim[0] ?? 1)).toBeLessThan(0.6);
      }
  });
});

describe('door wear', () => {
  it('shares no plane with the margins of the fields', () => {
    const m = doorLeaf(0);
    const flat: { x: number; box: number[] }[] = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const p = [0, 1, 2].map((k) => {
        const v = (m.indices[t + k] ?? 0) * 3;
        return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
      });
      const of = (k: number): number[] => p.map((q) => q[k] ?? 0);
      const [x, ys, zs] = [of(0), of(1), of(2)];
      // Up to 2 mm off the front face, at 35 mm: margins, scuffs and bare paint.
      if (x.every((v) => v > 0.0352 && v < 0.037 && Math.abs(v - (x[0] ?? 0)) < 1e-6))
        flat.push({
          x: x[0] ?? 0,
          box: [Math.min(...ys), Math.max(...ys), Math.min(...zs), Math.max(...zs)],
        });
    }
    const margins = flat.filter(
      ({ box: [y0 = 0, y1 = 0, z0 = 0, z1 = 0] }) => y1 - y0 > 0.15 && z1 - z0 > 0.5,
    );
    expect([margins.length, flat.length > 30]).toEqual([8, true]);
    for (const a of flat.filter((f) => !margins.includes(f)))
      for (const b of margins) {
        const [dy = 0, dz = 0] = [0, 2].map(
          (k) =>
            Math.min(a.box[k + 1] ?? 0, b.box[k + 1] ?? 0) - Math.max(a.box[k] ?? 0, b.box[k] ?? 0),
        );
        expect(Math.abs(a.x - b.x) < 2e-4 && dy > 1e-6 && dz > 1e-6).toBe(false);
      }
  });
});

const part = (name: string, lod: 0 | 1 | 2 = 0): Mesh => {
  const mesh = compiled(sound_demo, lod).parts.find((p) => p.name === name)?.mesh;
  if (!mesh) throw new Error(`no ${name}`);
  return mesh;
};
/** The three corner colours of every triangle. */
const triangles = (m: Mesh): string[][] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) =>
    [0, 1, 2].map((k) => {
      const v = (m.indices[t * 3 + k] ?? 0) * 3;
      return Array.from(m.colors.slice(v, v + 3), (c) => c.toFixed(3)).join(' ');
    }),
  );

// The wood strip is a floor, and its boards' ends stood in the middle of planks and jambs; the pits of cast
// iron, finer than a strip can hold across its width, came out as upright dashes like bark.
describe('the strips of the exhibits', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: no board ends in its middle and no iron looks like bark`, () => {
      for (const name of ['crate', 'door_frame', 'engine_bearers', 'engine_block']) {
        const { uvs } = part(name, lod);
        for (const id of ['wood', 'iron_cast'] as const) {
          const { v0, v1 } = stripRect(id);
          const worn = uvs.filter((v, i) => i % 2 === 1 && v > v0 && v < v1).length;
          expect([name, id, worn]).toEqual([name, id, 0]);
        }
      }
    });
});

// Paint went from the lock in one pale oval that faded into the green, as if sprayed.
describe('the paint round the lock', () => {
  it('ends sharply, close to the edge that hands touch', () => {
    const leaf = doorLeaf(0);
    const tris = triangles(leaf);
    const count = new Map<string, number>();
    for (const [a = ''] of tris) count.set(a, (count.get(a) ?? 0) + 1);
    const paint = triangles(doorLeaf(2))[0]?.[0] ?? '';
    // Off the door: brass, iron and shadow are whole triangles too, only the boots' dirt fades.
    const fading = tris.filter((t) => t.includes(paint) && new Set(t).size > 1).length;
    // Two rows of seven dirty columns: one triangle in four of them starts in the paint, on both faces.
    expect(fading).toBeLessThanOrEqual(24);
  });
});

// The oil was three discs of one colour, eighteen corners each, lying across planks and gaps alike.
describe('the oil under the engine', () => {
  it('fades out in the wood and leaves the gaps between the planks open', () => {
    const m = part('oil_stain');
    // The wood is no darker than 0.25 anywhere, and what is one colour is wood.
    const flat = triangles(m).filter((t) => new Set(t).size === 1);
    expect(flat.filter(([a = '']) => Number(a.split(' ')[0]) < 0.25)).toHaveLength(0);
    for (let t = 0; t < m.indices.length; t += 3) {
      const y = [0, 1, 2].map((k) => m.positions[(m.indices[t + k] ?? 0) * 3 + 1] ?? 0);
      expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.147);
    }
  });
});
