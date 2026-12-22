// The cuts an ore vein is made with. Failure first: a corner on a wall came out twice, a normal between two
// that lean apart was too short, and where two veins cross one triangle both drew the ground they share.

import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { clip, outsideVein } from './veins.ts';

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
