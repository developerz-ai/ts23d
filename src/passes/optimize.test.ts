import { describe, expect, it } from 'bun:test';
import { type Mesh, MeshBuilder, merge, triangleCount } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { optimize } from './optimize.ts';
import { cacheStats, forsyth } from './optimize-cache.ts';
import { cellOf, DEFAULT_WELD, slotOf, weld } from './optimize-weld.ts';

/** A grid of quads with every quad's 4 vertices emitted separately (worst case for the cache). */
function soup(n: number): Mesh {
  const b = new MeshBuilder();
  const v = (x: number, y: number) =>
    b.vertex({ p: [x, y, 0], n: [0, 0, 1], uv: [x / n, y / n], color: [0.5, 0.5, 0.5] });
  // Column-major order so the input is cache-hostile.
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++) b.quad(v(x, y), v(x + 1, y), v(x + 1, y + 1), v(x, y + 1));
  return b.build();
}

const sortedTris = (m: Mesh): string[] => {
  const out: string[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const pts = [0, 1, 2].map((k) => {
      const i = m.indices[t + k] ?? 0;
      return [0, 1, 2].map((c) => (m.positions[i * 3 + c] ?? 0).toFixed(4)).join(',');
    });
    // Rotation-invariant, winding-preserving: start at the smallest corner.
    const r = pts.indexOf([...pts].sort()[0] ?? '');
    out.push([0, 1, 2].map((k) => pts[(r + k) % 3]).join('|'));
  }
  return out.sort();
};

describe('optimize', () => {
  it('finds a slot for each vertex of a regular grid after a few, whatever power of two its step is', () => {
    const n = 192;
    const size = 131_072;
    for (const step of [1, 1024, 262_144]) {
      const b = new MeshBuilder();
      for (let i = 0; i < n * n; i++)
        b.vertex({
          p: [(i % n) * step, Math.floor(i / n) * step, 0],
          n: [0, 0, 1],
          uv: [0, 0],
          color: [1, 1, 1],
        });
      const m = b.tri(0, 1, n).build();
      const grid = { ...DEFAULT_WELD, position: 1 };
      const cell = new Int32Array(12);
      const taken = new Uint8Array(size);
      let passed = 0;
      for (let i = 0; i < n * n; i++) {
        cellOf(m, i, grid, cell);
        let slot = slotOf(cell, size);
        for (; taken[slot] && passed < 4 * n * n; slot = (slot + 1) % size) passed++;
        taken[slot] = 1;
      }
      // By their low bits the vertices 2^18 apart all start at one slot: seven hundred million passed.
      expect([step, passed < 4 * n * n]).toEqual([step, true]);
      expect(weld(m, grid).mesh.positions.length).toBe(n * n * 3);
    }
  });

  it('drops degenerate and duplicate triangles, keeps double-sided ones', () => {
    const b = new MeshBuilder();
    const v = (x: number, y: number) =>
      b.vertex({ p: [x, y, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] });
    const [a, c, d] = [v(0, 0), v(1, 0), v(0, 1)];
    const line = v(2, 0);
    b.tri(a, c, d).tri(c, d, a).tri(a, c, line).tri(a, a, c).tri(a, d, c);
    const { report, mesh } = optimize(b.build());
    expect(report.degenerate).toBe(2);
    expect(report.duplicate).toBe(1);
    expect(mesh.indices.length / 3).toBe(2);
  });

  it('keeps hard edges: vertices with different normals never weld', () => {
    const b = new MeshBuilder();
    const p: [number, number, number] = [0, 0, 0];
    b.vertex({ p, n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] });
    b.vertex({ p, n: [1, 0, 0], uv: [0, 0], color: [1, 1, 1] });
    b.vertex({ p: [1, 0, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] });
    b.vertex({ p: [0, 1, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] });
    b.tri(0, 2, 3).tri(1, 2, 3);
    expect(optimize(b.build()).report.verticesAfter).toBe(4);
  });

  it('welds a triangle soup and lowers ACMR without changing the surface', () => {
    const m = soup(16);
    const { mesh, report } = optimize(m);
    expect(report.verticesBefore).toBe(16 * 16 * 4);
    expect(report.verticesAfter).toBe(17 * 17);
    expect(report.acmr).toBeLessThan(report.acmrBefore);
    expect(report.acmr).toBeLessThan(0.8);
    expect(report.atvr).toBeLessThan(1.3);
    expect(sortedTris(mesh)).toEqual(sortedTris(m));
  });

  it('is deterministic', () => {
    const a = optimize(soup(12)).mesh;
    const b = optimize(soup(12)).mesh;
    expect(Bun.hash(a.indices)).toBe(Bun.hash(b.indices));
    expect(Bun.hash(a.positions)).toBe(Bun.hash(b.positions));
  });

  it('forsyth beats input order on a cache-hostile strip, and ACMR math is right', () => {
    // A single triangle: 3 misses / 1 tri.
    expect(cacheStats(Uint32Array.from([0, 1, 2]), 3).acmr).toBe(3);
    const m = optimize(soup(20), { vertexCache: false }).mesh;
    const re = forsyth(m.indices, m.positions.length / 3);
    const n = m.positions.length / 3;
    expect(cacheStats(re, n).acmr).toBeLessThan(cacheStats(m.indices, n).acmr);
  });
});

describe('optimize weldEpsilon', () => {
  const two = merge([
    box({ size: [1, 1, 1], color: [1, 1, 1] }),
    box({ size: [1, 1, 1], at: [5, 0, 0], color: [1, 1, 1] }),
  ]);
  it('rejects 0, negative, NaN and huge tolerances (1e9 welds boxes 5 m apart)', () => {
    for (const weldEpsilon of [0, -1e-5, Number.NaN, 0.02, 1e9])
      expect(() => optimize(two, { weldEpsilon })).toThrow('T3D_RECIPE_INVALID');
  });

  it('accepts up to 1 cm and keeps both boxes', () => {
    expect(triangleCount(optimize(two, { weldEpsilon: 0.01 }).mesh)).toBe(24);
  });
});

describe('optimize keeps skin and morph data (D46)', () => {
  it('carries joints, weights and morph displacements through weld + reorder', () => {
    const base = soup(3);
    const n = base.positions.length / 3;
    const joints = new Uint16Array(n * 4);
    const weights = new Float32Array(n * 4);
    const disp = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const x = base.positions[v * 3] ?? 0;
      joints[v * 4] = x < 1.5 ? 0 : 1;
      weights[v * 4] = 1;
      disp[v * 3 + 2] = x;
    }
    const out = optimize({ ...base, joints, weights, morphs: [{ name: 'lift', positions: disp }] });
    const m = out.mesh;
    const k = m.positions.length / 3;
    expect(m.joints?.length).toBe(k * 4);
    expect(m.weights?.length).toBe(k * 4);
    expect(m.morphs?.[0]?.positions.length).toBe(k * 3);
    for (let v = 0; v < k; v++) {
      const x = m.positions[v * 3] ?? 0;
      expect(m.joints?.[v * 4]).toBe(x < 1.5 ? 0 : 1);
      expect(m.morphs?.[0]?.positions[v * 3 + 2]).toBeCloseTo(x, 6);
    }
  });
});
