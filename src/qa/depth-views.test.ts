// What a view shows is what each pixel sees when every triangle is tried on it: cutting a row to
// the triangle and drawing two sides in one pass change nothing.

import { describe, expect, it } from 'bun:test';
import { type Bounds, createRng, type Mesh } from '../core/index.ts';
import { depthView, depthViews, VIEW_NAMES, viewName } from './depth-views.ts';

const rng = createRng(5);
/** Triangles from specks to needles right across the 1 m cube. */
const mesh = (n: number): Mesh => {
  const positions = new Float32Array(n * 9).map((_, i) => {
    const needle = Math.floor(i / 9) % 2 === 0;
    return needle && i % 9 >= 3 && i % 9 < 6 ? 0 : rng.range(0, 1);
  });
  // Needles: the second corner beside the first.
  for (let t = 0; t < n; t += 2)
    for (let k = 0; k < 3; k++)
      positions[t * 9 + 3 + k] = (positions[t * 9 + k] ?? 0) + rng.range(-0.004, 0.004);
  return {
    positions,
    normals: new Float32Array(n * 9),
    uvs: new Float32Array(n * 6),
    colors: new Float32Array(n * 9),
    indices: new Uint32Array(n * 3).map((_, i) => i),
  };
};
const meshes = [mesh(40), mesh(40)];
const bounds: Bounds = { min: [0, 0, 0], max: [1, 1, 1] };
const PX = 0.02;

/** Depth and owner of a pixel from the +Z side, each triangle tried on its own. */
function look(col: number, row: number): readonly [number, number] {
  let best = Infinity;
  let owner = -1;
  const x = (col + 0.5) * PX;
  const y = (row + 0.5) * PX;
  meshes.forEach(({ positions: P }, pi) => {
    for (let o = 0; o < P.length; o += 9) {
      const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, cx = 0, cy = 0, cz = 0] =
        P.subarray(o);
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
      const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const d = 1 - (u * az + v * bz + (1 - u - v) * cz);
      if (d < best) [best, owner] = [d, pi];
    }
  });
  return [best, owner];
}

describe('depth views', () => {
  it('leaves a pixel no triangle covers empty', () => {
    const v = depthView([], bounds, 2, 1, PX);
    expect([v.width, v.height]).toEqual([50, 50]);
    expect([...v.depth].every((d) => d === Infinity) && [...v.part].every((p) => p === -1)).toBe(
      true,
    );
  });

  it('gives every pixel the nearest triangle over it', () => {
    const v = depthView(meshes, bounds, 2, 1, PX);
    let covered = 0;
    for (let k = 0; k < v.depth.length; k++) {
      const [d, owner] = look(k % v.width, Math.floor(k / v.width));
      if (d < Infinity) covered++;
      expect(v.part[k]).toBe(owner);
      if (d < Infinity) expect(Math.abs((v.depth[k] ?? 0) - d)).toBeLessThan(1e-5);
    }
    expect(covered).toBeGreaterThan(1000);
  });

  it('draws two sides in one pass as it draws each alone', () => {
    const all = depthViews(meshes, bounds, PX);
    expect(all.map(viewName)).toEqual([...VIEW_NAMES]);
    for (const v of all) expect(depthView(meshes, bounds, v.axis, v.sign, PX)).toEqual(v);
  });
});
