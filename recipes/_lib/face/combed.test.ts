// The hair mass wears painted strands (combed.ts). They follow the comb and run on from triangle to
// triangle; laid on each triangle by itself they were a mosaic, and solved too briefly they were marble (D1413).

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { cross, dot, len, mul, norm, sub } from '../bust/kit.ts';
import { COMBED, type Comb, combed, combedWhere } from './combed.ts';

/** A dome 9 cm in radius, `n` rings of `2n`: a cap. */
function dome(n: number): Mesh {
  const p: number[] = [];
  const idx: number[] = [];
  const around = 2 * n;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i < around; i++) {
      const a = (2 * Math.PI * i) / around;
      const b = 0.25 + (1.1 * j) / n;
      p.push(dmath.sin(b) * dmath.cos(a), dmath.sin(b) * dmath.sin(a), dmath.cos(b));
      if (j === n) continue;
      const [q, r] = [j * around + i, j * around + ((i + 1) % around)];
      idx.push(q, q + around, r + around, q, r + around, r);
    }
  return {
    positions: Float32Array.from(p, (v) => v * 0.09),
    normals: Float32Array.from(p),
    colors: Float32Array.from(p, () => 0.3),
    uvs: new Float32Array((p.length / 3) * 2),
    indices: Uint32Array.from(idx),
  };
}
/** Drawn straight back: a comb whose strands a dome can follow. (Where hair runs together from all
 *  sides, as at a nape, no even strands do.) */
const back: Comb = () => [-1, 0, 0];

/** How far the strands lie off the comb, degrees: the mean over the triangles, by the slope of U. */
function off(m: Mesh, comb: Comb): number {
  const r = stripRect(COMBED);
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  let sum = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map(at) as [Vec3, Vec3, Vec3];
    const u = v.map((i) => (((m.uvs[i * 2] ?? 0) - r.u0) / (r.u1 - r.u0)) * r.metres);
    const n = norm(cross(sub(b, a), sub(c, a)));
    const [e, f] = [sub(b, a), sub(c, a)];
    // The slope of U in the triangle's plane; the strands lie square to it.
    const [g, h] = [cross(f, n), cross(n, e)];
    const d = dot(e, cross(f, n)) || 1e-12;
    const [du, dv] = [(u[1] ?? 0) - (u[0] ?? 0), (u[2] ?? 0) - (u[0] ?? 0)];
    const slope: Vec3 = [
      (g[0] * du + h[0] * dv) / d,
      (g[1] * du + h[1] * dv) / d,
      (g[2] * du + h[2] * dv) / d,
    ];
    const mid = mul([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]], 1 / 3);
    const way = comb(mid, n);
    const lie = norm(sub(way, mul(n, dot(way, n))));
    const lean = Math.abs(dot(lie, slope)) / (len(slope) || 1e-12);
    sum += (dmath.asin(Math.min(1, lean)) * 180) / Math.PI;
  }
  return (sum * 3) / m.indices.length;
}

describe('combed hair (D1413)', () => {
  it.each([8, 24])('lies along the comb on a cap of %i rings', (n) => {
    expect(off(combed(dome(n), back), back)).toBeLessThan(12);
  });

  it('is solved to the end: a fine cap’s strands lie as a coarse one’s do', () => {
    // (A swirl lies far from where the solve starts: broken off after 200 plain passes the fine cap is 7° worse.)
    const swirl: Comb = (p) => [-1 - p[1] * 8, p[0] * 14 + p[1] * 20, -0.3];
    const [fine, coarse] = [40, 8].map((n) => off(combed(dome(n), swirl), swirl)) as [
      number,
      number,
    ];
    expect(fine).toBeLessThan(coarse + 2);
  });

  it('fails on marble: strands that know nothing of the comb lie far off it', () => {
    const m = combed(dome(8), back);
    const uvs = m.uvs.map((v, i) => (i % 2 === 0 ? v + 0.02 * dmath.sin(i * 1.7) : v));
    expect(off({ ...m, uvs }, back)).toBeGreaterThan(25);
  });

  it('is no mosaic: a cap has no more vertices than it had', () => {
    const m = dome(8);
    expect(combed(m, back).positions.length).toBe(m.positions.length);
  });

  it('takes the region it is given, in the hair’s colour, and leaves the skin as it was', () => {
    const m = dome(8);
    const top = 0.05;
    const out = combedWhere(m, { region: (p) => top - p[2], comb: back, color: [0.2, 0.1, 0.05] });
    expect(out.indices.length).toBe(m.indices.length);
    const r = stripRect(COMBED);
    for (let i = 0; i < out.positions.length / 3; i++) {
      const v = out.uvs[i * 2 + 1] ?? 0;
      const hair = v > r.v0 && v < r.v1;
      if (hair) expect(out.positions[i * 3 + 2] ?? 0).toBeGreaterThan(top);
      // (Red over blue is 4 in the hair, 1 in the skin.)
      expect((out.colors[i * 3] ?? 0) / (out.colors[i * 3 + 2] ?? 1)).toBeCloseTo(hair ? 4 : 1, 3);
    }
  });
});
