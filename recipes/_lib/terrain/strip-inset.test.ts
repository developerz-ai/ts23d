// Organic-mesh strip UVs. Failure first: the library's per-vertex projection crams metres of
// texture into the triangles that straddle an axis switch; per-face projection must not.

import { describe, expect, it } from 'bun:test';
import { type Mesh, sdf, stripRect } from '@developerz.ai/ts23d';
import { projectStripUV, STRIP_INSET, trueBand } from './strip-inset.ts';

const STRIP = 'concrete';
const lumpy = (): Mesh =>
  sdf({
    field: (p) => Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) - 2,
    bounds: [
      [-3, -3, -3],
      [3, 3, 3],
    ],
    resolution: 0.25,
    color: [1, 1, 1],
    strip: STRIP,
  });

/** Largest ratio of a triangle edge's U run (metres) to its 3D length. */
function worstStretch(m: Mesh): number {
  const r = stripRect(STRIP);
  const perMetre = (r.u1 - r.u0) / r.metres;
  let worst = 0;
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = m.indices[t + k] ?? 0;
      const b = m.indices[t + ((k + 1) % 3)] ?? 0;
      const du = Math.abs((m.uvs[a * 2] ?? 0) - (m.uvs[b * 2] ?? 0)) / perMetre;
      const dx = (m.positions[a * 3] ?? 0) - (m.positions[b * 3] ?? 0);
      const dy = (m.positions[a * 3 + 1] ?? 0) - (m.positions[b * 3 + 1] ?? 0);
      const dz = (m.positions[a * 3 + 2] ?? 0) - (m.positions[b * 3 + 2] ?? 0);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 1e-6) worst = Math.max(worst, du / d);
    }
  return worst;
}

describe('projectStripUV', () => {
  it('the library mapping crams texture into axis-switch triangles (the defect)', () => {
    expect(worstStretch(lumpy())).toBeGreaterThan(3);
  });
  it('never runs U faster than the surface after per-face projection', () => {
    const m = projectStripUV(lumpy(), STRIP, 1);
    expect(worstStretch(m)).toBeLessThanOrEqual(1.0001);
    expect(m.indices.length).toBe(lumpy().indices.length);
  });
  it('magnifies U by `uScale` (big triangles keep square texels with a band as many times taller)', () => {
    const m = projectStripUV(lumpy(), STRIP, 4, 4);
    const w = worstStretch(m);
    expect(w).toBeLessThanOrEqual(0.2501);
    expect(w).toBeGreaterThan(0.2);
  });
});

describe('trueBand', () => {
  it('maps as many strip metres up as along, so a round speckle stays round', () => {
    const r = stripRect(STRIP);
    // A wall 0.4 m wide and tall, facing +X, inside one band.
    const wall: Mesh = {
      positions: new Float32Array([0, 0, 0, 0, 0.4, 0, 0, 0.4, 0.4, 0, 0, 0.4]),
      normals: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]),
      uvs: new Float32Array(8),
      colors: new Float32Array(12),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };
    const run = (vMetres: number): number => {
      const m = projectStripUV(wall, STRIP, vMetres);
      const along = (Math.abs((m.uvs[2] ?? 0) - (m.uvs[0] ?? 0)) / (r.u1 - r.u0)) * r.metres;
      const up = Math.abs(((m.uvs[5] ?? 0) - (m.uvs[3] ?? 0)) / (r.v1 - r.v0));
      return up / along;
    };
    // The strip's row stands for 1 m.
    expect(run(1)).toBeCloseTo(1 - 2 * STRIP_INSET, 3);
    expect(run(trueBand(1))).toBeCloseTo(1, 3);
  });
});

describe('projectStripUV on a strip', () => {
  it('keeps every V off the padded rows', () => {
    const r = stripRect(STRIP);
    const lo = Math.min(r.v0, r.v1);
    const h = Math.abs(r.v1 - r.v0);
    const raw = lumpy();
    const near = (m: Mesh): boolean => {
      for (let i = 1; i < m.uvs.length; i += 2) {
        const f = ((m.uvs[i] ?? 0) - lo) / h;
        if (f < STRIP_INSET - 1e-4 || f > 1 - STRIP_INSET + 1e-4) return true;
      }
      return false;
    };
    expect(near(raw)).toBe(true);
    expect(near(projectStripUV(raw, STRIP, 1))).toBe(false);
  });
});
