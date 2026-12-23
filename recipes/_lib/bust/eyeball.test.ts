import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import type { EyeSpec } from './eye.ts';
import { eyeball } from './eyeball.ts';

const spec: EyeSpec = {
  centre: [0, 0, 0],
  r: 0.012,
  iris: 0.0058,
  upper: 0.25,
  lower: 0.12,
  lid: 0.002,
  colours: {
    sclera: [0.86, 0.84, 0.8],
    iris: [0.3, 0.4, 0.5],
    pupil: [0.03, 0.02, 0.02],
    wet: [0.8, 0.5, 0.5],
    caruncle: [0.8, 0.5, 0.5],
  },
};
/** Angles from the gaze of the vertices in a colour. */
const angles = (m: Mesh, is: (r: number, b: number) => boolean): number[] => {
  const out: number[] = [];
  for (let i = 0; i < m.positions.length / 3; i++) {
    if (!is(m.colors[i * 3] ?? 0, m.colors[i * 3 + 2] ?? 0)) continue;
    const [x = 0, y = 0, z = 0] = m.positions.slice(i * 3, i * 3 + 3);
    out.push(dmath.atan2(dmath.hypot(y, z), x));
  }
  return out;
};
const dark = (r: number): boolean => r < 0.05;

describe('eyeball', () => {
  it('fails on a square pupil: its edge is one circle at every LOD', () => {
    for (const cell of [0.0017, 0.0034, 0.012]) {
      const edge = angles(eyeball(spec, cell), dark).filter((a) => a > 0.01);
      expect(edge.length).toBeGreaterThanOrEqual(6);
      expect(Math.max(...edge) - Math.min(...edge)).toBeLessThan(1e-4);
    }
  });

  it('a slit pupil is tall and narrow, inside the iris', () => {
    const edge = angles(eyeball({ ...spec, pupil: 'slit' }, 0.0017), dark).filter((a) => a > 0.01);
    expect(Math.max(...edge) / Math.min(...edge)).toBeGreaterThan(3);
    expect(Math.max(...edge)).toBeLessThan(dmath.asin(spec.iris / spec.r));
  });

  it('is closed, and light at the far LOD', () => {
    for (const cell of [0.0017, 0.0034, 0.012]) {
      const m = eyeball(spec, cell);
      const key = (i: number): string =>
        [0, 1, 2].map((c) => (m.positions[i * 3 + c] ?? 0).toFixed(7)).join(',');
      const edges = new Map<string, number>();
      for (let t = 0; t < m.indices.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const k = [key(m.indices[t + e] ?? 0), key(m.indices[t + ((e + 1) % 3)] ?? 0)];
          edges.set(k.sort().join('|'), (edges.get(k.join('|')) ?? 0) + 1);
        }
      expect([cell, [...edges.values()].every((n) => n === 2)]).toEqual([cell, true]);
    }
    expect(eyeball(spec, 0.012).indices.length / 3).toBeLessThanOrEqual(60);
  });

  it('a far eye is a wide iris in one flat colour round a pupil that is still dark', () => {
    const cell = 0.012;
    const far = eyeball(spec, cell, 0, true);
    const wide = (m: Mesh): number => Math.max(...angles(m, (r) => r > 0.05 && r < 0.6));
    expect(wide(far)).toBeGreaterThan(1.3 * wide(eyeball(spec, cell)));
    // One colour for the whole iris (near, it fades toward its rim), and a pupil.
    const tones = (m: Mesh): number =>
      new Set(
        [...m.colors].filter((c, i) => i % 3 === 0 && c > 0.05 && c < 0.6).map((c) => c.toFixed(4)),
      ).size;
    expect(tones(far)).toBe(1);
    expect(tones(eyeball(spec, cell))).toBeGreaterThan(1);
    expect(angles(far, dark).length).toBeGreaterThanOrEqual(7);
  });

  it('the lid’s shadow darkens the top of the ball and not the bottom', () => {
    const lum = (m: Mesh, top: boolean): number => {
      let [sum, n] = [0, 0];
      for (let v = 0; v < m.positions.length / 3; v++) {
        const z = m.positions[v * 3 + 2] ?? 0;
        if (top ? z > 0.007 : z < -0.007) {
          sum += m.colors[v * 3] ?? 0;
          n++;
        }
      }
      return sum / n;
    };
    const plain = eyeball(spec, 0.002);
    const shaded = eyeball(spec, 0.002, 0.55);
    expect(lum(shaded, true)).toBeLessThan(lum(plain, true) * 0.6);
    expect(lum(shaded, false)).toBeCloseTo(lum(plain, false), 6);
    // Up to the centre line itself: nothing under a twentieth of the radius below it, a breath above.
    const lost = (from: number, to: number): number[] =>
      Array.from({ length: plain.positions.length / 3 }, (_, v) => v)
        .filter((v) => {
          const h = (plain.positions[v * 3 + 2] ?? 0) / spec.r;
          return h > from && h < to;
        })
        .map((v) => 1 - (shaded.colors[v * 3] ?? 0) / (plain.colors[v * 3] ?? 1));
    expect(lost(-0.6, -0.051).length).toBeGreaterThan(20);
    expect(Math.max(...lost(-0.6, -0.051))).toBeLessThan(1e-6);
    expect(Math.max(...lost(-0.051, 0.001))).toBeLessThan(0.03);
  });
});
