import { describe, expect, it } from 'bun:test';
import { dmath, MeshBuilder } from '@developerz.ai/ts23d';
import { len, sub, type V } from '../kit.ts';
import { clothCreases, openEdge } from './creases.ts';
import type { Form } from './form.ts';
import { deg, type Outfit, toSkinEdge, UNDER } from './tailor.ts';

/** A drum 0.2 m across and 0.4 m high as a form; its angle is signed, as a bust's is. */
const at = (a: number, t: number): V => [0.1 * dmath.cos(a), 0.1 * dmath.sin(a), 0.4 * (1 - t)];
const drum = {
  at,
  length: () => 0.4,
  locate: (p: V) => ({ a: dmath.atan2(p[1], p[0]), t: 1 - p[2] / 0.4, out: 0 }),
} as unknown as Form;

describe('where creases are declared', () => {
  it('keeps a point exactly one step from its neighbour: thinned, a hem had holes two steps wide', () => {
    const b = new MeshBuilder();
    const [i = 0, j = 0, k = 0, l = 0] = (
      [
        [0, 0, 0],
        [0.125, 0, 0],
        [0.125, 0.125, 0],
        [0, 0.125, 0],
      ] as const
    ).map((p) => b.vertex({ p, n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] }));
    b.quad(i, j, k, l);
    const found = openEdge(b.build(), 0.0625);
    expect(found.length).toBe(8);
    for (const mid of [
      [0.0625, 0, 0],
      [0.125, 0.0625, 0],
    ] as V[])
      expect(Math.min(...found.map((p) => len(sub(p, mid))))).toBeLessThan(1e-6);
  });

  it('walks an open edge: a hem of long edges is covered in its middle too', () => {
    const b = new MeshBuilder();
    const corners: V[] = [
      [0, 0, 0],
      [0.1, 0, 0],
      [0.1, 0.1, 0],
      [0, 0.1, 0],
    ];
    const [a = 0, c = 0, d = 0, e = 0] = corners.map((p) =>
      b.vertex({ p, n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] }),
    );
    b.quad(a, c, d, e);
    const found = openEdge(b.build(), 0.012);
    // Four corners were all it had.
    expect(found.length).toBeGreaterThan(16);
    for (let k = 0; k <= 50; k++) {
      const p: V = [0.002 * k, 0, 0];
      expect(Math.min(...found.map((q) => len(sub(p, q))))).toBeLessThan(0.012);
    }
  });

  it('follows the skin’s cut down both sides of a slit: outfits read a signed angle', () => {
    const slit: Outfit = {
      shows: (a) => 0.1 + 0.4 * Math.max(0, 1 - Math.abs(a) / deg(20)),
      pieces: () => [],
    };
    const spots = clothCreases(slit, drum, 1, { skin: ['head'] }).map((c): V => [...(c.at as V)]);
    expect(spots.length).toBeGreaterThan(20);
    // The cut itself, as the skin is built: where `toSkinEdge` is nought.
    for (const d of [-170, -90, -12, -7, 0, 7, 12, 90, 170]) {
      const a = deg(d);
      const t = slit.shows(a) + UNDER / 0.4;
      expect(toSkinEdge(slit, drum, a, t)).toBeCloseTo(0, 9);
      const near = Math.min(...spots.map((q) => len(sub(at(a, t), q))));
      expect([d, near < 0.018]).toEqual([d, true]);
    }
  });
});
