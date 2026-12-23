// A floor that runs on behind the camera is seen up to the edge of the picture. Failure first: one corner
// behind the eye took the whole triangle away, and a street had a white wedge for its pavement.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '../core/index.ts';
import type { PerspectiveCamera } from './camera.ts';
import { beforeEye, type Corner, NEAR } from './near-clip.ts';
import type { Scene } from './scene.ts';
import { rasteriseVis } from './vis-buffer.ts';

/** 2 m over the floor, looking along +X and a little down. */
const DOWN = 0.2;
const L = Math.sqrt(1 + DOWN * DOWN);
const cam: PerspectiveCamera = {
  eye: [0, 0, 2],
  f: [1 / L, 0, -DOWN / L],
  r: [0, -1, 0],
  u: [DOWN / L, 0, 1 / L],
  focal: 60,
  cx: 40,
  cy: 30,
  width: 80,
  height: 60,
};

/** Bare triangles: what the visibility buffer reads of a scene. */
function scene(corners: readonly Vec3[]): Scene {
  const n = corners.length;
  return {
    positions: Float32Array.from(corners.flat()),
    uvs: new Float32Array(n * 2),
    indices: Uint32Array.from(corners, (_, i) => i),
    surface: new Uint8Array(n / 3),
    texSet: new Uint8Array(n / 3),
    sets: [],
    triangles: n / 3,
  } as unknown as Scene;
}
/** 40 m wide, from 30 m behind the eye to 50 m before it, as two triangles. */
const FLOOR: readonly Vec3[] = [
  [-30, -20, 0],
  [50, -20, 0],
  [50, 20, 0],
  [-30, -20, 0],
  [50, 20, 0],
  [-30, 20, 0],
];

describe('a triangle that reaches behind the eye', () => {
  it('fills the picture up to its edge, and each pixel shows the place its ray meets', () => {
    const s = scene(FLOOR);
    const seen = rasteriseVis(s, cam, 64);
    let covered = 0;
    for (let y = 0; y < cam.height; y++)
      for (let x = 0; x < cam.width; x++) {
        // The ray through the pixel, and where it meets the floor.
        const [sx, sy] = [(x + 0.5 - cam.cx) / cam.focal, (cam.cy - y - 0.5) / cam.focal];
        const d = [0, 1, 2].map(
          (k) => (cam.f[k] ?? 0) + sx * (cam.r[k] ?? 0) + sy * (cam.u[k] ?? 0),
        );
        const far = -2 / (d[2] ?? 0);
        const [fx, fy] = [far * (d[0] ?? 0), far * (d[1] ?? 0)];
        const hit = far > 0 && fx < 49.9 && Math.abs(fy) < 19.9;
        const i = y * cam.width + x;
        const t = seen.tri[i] ?? -1;
        if (hit) expect([x, y, t >= 0]).toEqual([x, y, true]);
        if (!hit || t < 0) continue;
        covered++;
        const [b1, b2] = [seen.b1[i] ?? 0, seen.b2[i] ?? 0];
        const at = (k: number): number =>
          (1 - b1 - b2) * (FLOOR[t * 3]?.[k] ?? 0) +
          b1 * (FLOOR[t * 3 + 1]?.[k] ?? 0) +
          b2 * (FLOOR[t * 3 + 2]?.[k] ?? 0);
        expect(Math.abs(at(0) - fx) + Math.abs(at(1) - fy)).toBeLessThan(2e-3 * (1 + far));
      }
    expect(covered).toBeGreaterThan(3000);
    // Down to the lowest row, where the floor lies nearest.
    expect(seen.tri.slice(-cam.width).every((t) => t >= 0)).toBe(true);
  });

  it('is nothing when all of it is behind, and itself when none is', () => {
    const at = (w: number, b1 = 0, b2 = 0): Corner => ({ x: b1, y: b2, w, b1, b2 });
    expect(beforeEye([at(-1), at(-2, 1), at(0, 0, 1)])).toEqual([]);
    const whole = [at(1), at(2, 1), at(3, 0, 1)] as const;
    expect(beforeEye(whole)).toEqual([[...whole]]);
    const behind = FLOOR.map(([x, y, z]): Vec3 => [x - 60, y, z]);
    expect(rasteriseVis(scene(behind), cam, 64).tri.every((t) => t < 0)).toBe(true);
  });

  it('meets its neighbour in one point on the edge they share, whichever way each runs along it', () => {
    const [a, b]: Corner[] = [
      { x: 0.1, y: 0.3, w: -0.7, b1: 0, b2: 0 },
      { x: 1.3, y: -0.2, w: 2.9, b1: 1, b2: 0 },
    ];
    const c: Corner = { x: 5, y: 5, w: 4, b1: 0, b2: 1 };
    if (!a || !b) throw new Error('two corners');
    const cut = (t: readonly [Corner, Corner, Corner]): string[] =>
      beforeEye(t)
        .flat()
        .filter((p) => p.w === NEAR)
        .map((p) => `${p.x} ${p.y}`);
    const one = new Set(cut([a, b, c]));
    expect(cut([b, a, c]).some((p) => one.has(p))).toBe(true);
  });
});
