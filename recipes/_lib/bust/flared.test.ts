import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, MeshBuilder, merge } from '@developerz.ai/ts23d';
import { flared } from './flared.ts';
import type { V } from './kit.ts';

/** An upright tube of radius `r` from z0 up to z1, facing outward. */
function tube(r: number, z0: number, z1: number): Mesh {
  const mb = new MeshBuilder();
  const N = 48;
  const rows = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Array.from({ length: N + 1 }, (_, i) => {
      const a = (2 * Math.PI * i) / N;
      const [c, s] = [dmath.cos(a), dmath.sin(a)];
      return mb.vertex({
        p: [r * c, r * s, z0 + (z1 - z0) * t],
        n: [c, s, 0],
        uv: [0, 0],
        color: [1, 1, 1],
      });
    }),
  );
  rows.slice(1).forEach((up, k) => {
    const down = rows[k] ?? up;
    for (let i = 0; i < N; i++) mb.quad(down[i] ?? 0, down[i + 1] ?? 0, up[i + 1] ?? 0, up[i] ?? 0);
  });
  return mb.build();
}

describe('the foot of a far neck', () => {
  const neck = tube(0.05, 0, 0.1);
  const under = (p: readonly number[]): number => 0.03 - (p[2] ?? 0);
  const out = ([x, y]: V): V => [x / dmath.hypot(x, y), y / dmath.hypot(x, y), 0];

  it('reaches the shirt it stood clear of; what shows above the edge stays', () => {
    const m = flared(neck, under, out, tube(0.06, -0.05, 0.06));
    let moved = 0;
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = m.positions.slice(i, i + 3);
      // (Up to the cloth's face and not past it: before, 1 cm of air all round.)
      const low = z < 0.03;
      if (low) moved++;
      const r = dmath.hypot(x, y);
      if (low) expect(r).toBeLessThan(0.06);
      expect(Math.abs(r - (low ? 0.06 : 0.05))).toBeLessThan(0.0006);
    }
    expect(moved).toBeGreaterThan(48);
  });

  it('fails on skin through a garment: a foot already between its two walls stays there', () => {
    const walls = merge([tube(0.049, -0.05, 0.06), tube(0.051, -0.05, 0.06)]);
    const m = flared(neck, under, out, walls);
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x = 0, y = 0] = m.positions.slice(i, i + 2);
      expect(dmath.hypot(x, y)).toBeLessThan(0.051);
    }
  });

  it('stays where it is when the clothes are out of reach', () => {
    const far = flared(neck, under, out, tube(0.08, -0.05, 0.06));
    expect(Array.from(far.positions)).toEqual(Array.from(neck.positions));
  });
});
