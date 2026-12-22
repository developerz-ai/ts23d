// The cuts an ore vein is made with. Failure first: a corner on a wall came out twice, a normal between two
// that lean apart was too short, and where two veins cross one triangle both drew the ground they share.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, heightfield, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { clip, outsideVein } from './vein-pieces.ts';
import { type Cracks, veinBands } from './veins.ts';

describe('vein clipping', () => {
  const corner = (x: number, y: number, s: number) =>
    ({ p: [x, y, 0], n: [0, 0, 1], s: [s, -9] }) as const;
  it('cuts a triangle to the band between the walls, and drops one outside it', () => {
    const tri = [corner(-4, 0, -4), corner(4, 0, 4), corner(0, 3, 0)];
    const band = clip(clip(tri, 0, 1), 0, -1);
    expect(band.length).toBe(5);
    for (const c of band) expect(Math.abs(c.s[0] ?? 9)).toBeLessThanOrEqual(1);
    expect(Math.min(...band.map((c) => c.p[0]))).toBeCloseTo(-1, 9);
    expect(clip([corner(0, 0, 2), corner(1, 0, 3), corner(0, 1, 4)], 0, 1)).toEqual([]);
  });
  it('keeps a corner that lies on the wall once, whichever side its neighbour is on', () => {
    const cut = clip([corner(0, 0, 1), corner(1, 0, 2), corner(0, 1, 0)], 0, 1);
    expect(cut.map((c) => c.p)).toEqual([
      [0, 0, 0],
      [0.5, 0.5, 0],
      [0, 1, 0],
    ]);
  });
  it('draws the ground two veins share once', () => {
    // Two bands 2 m wide that cross on one triangle: along X, and along Y down to y = 0.
    const both = (x: number, y: number) =>
      ({ p: [x, y, 0], n: [0, 0, 1], s: [y, -9, x, -y] }) as const;
    const tri = [both(-6, -4), both(6, -4), both(0, 8)];
    const band = (v: number) => clip(clip(clip(tri, 2 * v, 1), 2 * v, -1), 2 * v + 1, 1);
    const size = (poly: ReturnType<typeof clip>): number =>
      poly.reduce((sum, a, i) => {
        const b = poly[(i + 1) % poly.length] ?? a;
        return sum + (a.p[0] * b.p[1] - a.p[1] * b.p[0]) / 2;
      }, 0);
    const [first, second] = [band(0), band(1)];
    const shared = clip(clip(second, 0, 1), 0, -1);
    expect(size(shared)).toBeGreaterThan(3);
    const rest = outsideVein(second, 0);
    expect(rest.reduce((sum, poly) => sum + size(poly), 0)).toBeCloseTo(
      size(second) - size(shared),
      9,
    );
    for (const poly of rest)
      expect(poly.every((c) => Math.abs(c.s[0] ?? 0) >= 1 - 1e-12)).toBe(true);
    expect(outsideVein(first, 0).reduce((sum, poly) => sum + size(poly), 0)).toBeCloseTo(0, 9);
  });
});

describe('vein normals', () => {
  it('stay unit length where a wall cuts between two that lean apart', () => {
    const lean = (x: number, s: number, n: readonly [number, number, number]) =>
      ({ p: [x, 0, 0], n, s: [s, -9] }) as const;
    const band = clip(
      [lean(0, 0, [0.8, 0, 0.6]), lean(1, 2, [-0.8, 0, 0.6]), lean(0, 0, [0, 1, 0])],
      0,
      1,
    );
    expect(band.length).toBe(4);
    for (const { n } of band) expect(dmath.norm(n)).toBeCloseTo(1, 9);
  });
});

describe('two veins on flat rock', () => {
  /** Level rock 2 m wide, and one triangle with its tip at (0, 6). */
  const rock = heightfield({
    rect: [-1, -1, 1, 1],
    cells: [8, 8],
    height: () => 0,
    color: [1, 1, 1],
  });
  const tip: Mesh = {
    positions: new Float32Array([-4, -4, 0, 4, -4, 0, 0, 6, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array(6),
    colors: new Float32Array(9).fill(1),
    indices: new Uint32Array([0, 1, 2]),
  };
  /** Vein 1|2 runs along X at y = `at`, vein 1|3 along Y at x = 0; the crack 2|3 is empty. */
  const cracks = (at: number): Cracks => ({
    seek: () => undefined,
    gap: 0,
    block: 1,
    next: 2,
    third: 3,
    filled: (a, b) => a === 1 || b === 1,
    side: (q: Vec3, a, b) => {
      const other = a === 1 ? b : a;
      return other === 2 ? q[1] - at : q[0];
    },
  });
  const bands = (on: Mesh, at: number, width: number, scrap: number, most?: number): Mesh =>
    veinBands(on, cracks(at), createRng(1), {
      width,
      lift: 0.01,
      split: 9,
      scrap,
      ...(most === undefined ? {} : { most }),
      lens: [0, 0, 1],
      out: () => [0, 0, 1],
      tint: () => [1, 1, 1],
    });
  /** How many triangles of the ore lie over a place. */
  const over = (m: Mesh, x: number, y: number): number => {
    let n = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = (m.indices[t + k] ?? 0) * 3;
        return [(m.positions[v] ?? 0) - x, (m.positions[v + 1] ?? 0) - y] as const;
      });
      if (!a || !b || !c) continue;
      const side = (p: readonly [number, number], q: readonly [number, number]): number =>
        p[0] * q[1] - p[1] * q[0];
      if (side(a, b) > 1e-9 && side(b, c) > 1e-9 && side(c, a) > 1e-9) n++;
    }
    return n;
  };
  it('are drawn once where they cross, far off too', () => {
    // Failure first: the far mesh drew both whole, at one height, and their grain flickered.
    const m = bands(rock, 0.1, 0.1, 1e-3, 200);
    // Both are there: the one along X, and the one along Y up to it.
    expect(over(m, -0.71, 0.113)).toBe(1);
    expect(over(m, 0.013, -0.71)).toBe(1);
    let most = 0;
    for (let x = -0.993; x < 1; x += 0.02)
      for (let y = -0.997; y < 1; y += 0.02) most = Math.max(most, over(m, x, y));
    expect(most).toBe(1);
    expect(over(m, 0.013, 0.113)).toBe(1);
  });
  it('are not drawn at all when no triangle is left for them', () => {
    expect(bands(rock, 0.1, 0.1, 1e-3, 200).indices.length).toBeGreaterThan(0);
    for (const none of [0, -30]) expect(bands(rock, 0.1, 0.1, 1e-3, none).indices.length).toBe(0);
  });
  it('leave their ground to each other where one is too small to draw', () => {
    // The first vein crosses only the triangle's very tip: less ore than is worth a triangle.
    expect(over(bands(tip, 5.9, 0.4, 0.1), 0.003, 5.65)).toBe(1);
  });
});
