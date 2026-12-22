// Failure first: a far wood of separate stands was a scatter of loose dark triangles.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, type TerrainGrid } from '@developerz.ai/ts23d';
import { canopy } from './canopy.ts';
import { pieceSizes } from './pieces.ts';

const grid: TerrainGrid = {
  nx: 2,
  ny: 2,
  rect: [-1000, -1000, 1000, 1000],
  z: new Float64Array(4),
};
/** A round wood, 500 m in radius, with a meadow 160 m wide through the middle. */
const forest = (x: number, y: number): number =>
  dmath.hypot(x, y) < 500 && Math.abs(x) > 80 ? 1 : 0;
/** Ground with a sharp ridge across the wood. */
const ground = (_: number, y: number): number => 60 * Math.max(0, 1 - Math.abs(y) / 60);
const wood = canopy({
  grid,
  ground,
  forest,
  triangles: 600,
  tall: [14, 42],
  color: [0.1, 0.2, 0.1],
  rng: createRng(5),
});

/** Height of the mesh over (x, y), or −∞ where it is open. */
function over(m: Mesh, x: number, y: number): number {
  let top = -Infinity;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    const at = (v: number | undefined, k: number): number => m.positions[(v ?? 0) + k] ?? 0;
    const [ax, ay, bx, by, cx, cy] = [at(a, 0), at(a, 1), at(b, 0), at(b, 1), at(c, 0), at(c, 1)];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area < 1) continue;
    const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
    const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    top = Math.max(top, u * at(a, 2) + v * at(b, 2) + (1 - u - v) * at(c, 2));
  }
  return top;
}

describe('canopy', () => {
  it('is one closed surface to a wood, inside its triangles', () => {
    // Two halves, the meadow between them.
    expect(pieceSizes(wood)).toHaveLength(2);
    expect(wood.indices.length / 3).toBeLessThanOrEqual(600);
    // Only the skirt's foot is open, and that is in the ground.
    const edges = new Map<string, number[]>();
    const key = (v: number): string =>
      [0, 1, 2].map((c) => Math.round((wood.positions[v * 3 + c] ?? 0) * 1e3)).join();
    for (let t = 0; t < wood.indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [wood.indices[t + k] ?? 0, wood.indices[t + ((k + 1) % 3)] ?? 0];
        const id = [key(a), key(b)].sort().join('|');
        edges.set(id, [...(edges.get(id) ?? []), a, b]);
      }
    for (const ends of edges.values())
      if (ends.length === 2)
        for (const v of ends) {
          const [x, y, z] = [0, 1, 2].map((c) => wood.positions[v * 3 + c] ?? 0);
          expect(z ?? 0).toBeLessThan(ground(x ?? 0, y ?? 0));
        }
  });

  it('covers the wood, the ridge in it too, and leaves the meadow open', () => {
    let [covered, all] = [0, 0];
    for (let x = -480; x <= 480; x += 40)
      for (let y = -480; y <= 480; y += 20) {
        const h = over(wood, x, y);
        if (Math.abs(x) < 40) expect(h).toBe(-Infinity);
        if (dmath.hypot(x, y) > 400 || Math.abs(x) < 160) continue;
        all++;
        if (h > ground(x, y)) covered++;
      }
    expect(covered / all).toBeGreaterThan(0.97);
  });

  it('is bumpy: its crowns stand at uneven heights over level ground', () => {
    const tall: number[] = [];
    for (let x = 160; x <= 400; x += 30) tall.push(over(wood, x, 150));
    expect(Math.max(...tall) - Math.min(...tall)).toBeGreaterThan(8);
  });
});
