// What a player knows the hall by from the crowd camera. Failure first: at LOD2 both gables were bare
// plaster, the round window was dark and the slab had no steps before its gate.
import { describe, expect, it } from 'bun:test';
import { type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { EAVES, HALF_X, PLINTH, PLINTH_OUT, WALL_T } from './plan.ts';
import {
  rts_barracks,
  rts_barracks_foundation,
  rts_barracks_foundation_rubble,
} from './rts_barracks.ts';

const WALL = HALF_X + WALL_T / 2;
const part = (asset: typeof rts_barracks, name: string): Mesh => {
  const m = compiled(asset, 2).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(name);
  return m;
};
/** Its vertices, each with its height on the trim sheet. */
const points = (m: Mesh): { p: Vec3; v: number }[] =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => ({
    p: [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0, m.positions[i * 3 + 2] ?? 0],
    v: m.uvs[i * 2 + 1] ?? 0,
  }));

describe('the far hall', () => {
  it('has dark oak on the plaster of both gables, a few centimetres off the wall', () => {
    const r = stripRect('oak');
    for (const end of [1, -1]) {
      const proud = points(part(rts_barracks, 'gables')).filter(
        ({ p }) => p[0] * end > WALL + 5e-4,
      );
      expect(proud.length).toBeGreaterThanOrEqual(16);
      for (const { p } of proud) expect(p[0] * end - WALL).toBeLessThanOrEqual(0.0501);
      // The brown is the oak strip's own: its vertex colour is a pale tint.
      const oak = proud.filter(({ v }) => v > r.v0 && v < r.v1);
      expect(oak.length).toBeGreaterThanOrEqual(12);
    }
  });

  it('is lit at the round window in front, and only there', () => {
    const lit = points(part(rts_barracks, 'windows')).filter(({ p }) => p[2] > EAVES + 0.4);
    expect(lit.length).toBeGreaterThanOrEqual(8);
    for (const { p } of lit) expect(p[0]).toBeWithin(WALL, WALL + 0.0501);
  });

  // Two millimetres apart: from a hundred metres an engine's depth buffer mixes them.
  it('has its layers a centimetre apart or more', () => {
    const at = ['gables', 'windows'].flatMap((name) =>
      points(part(rts_barracks, name))
        .filter(({ p }) => p[2] > EAVES + 0.4 && p[0] > WALL - 5e-4)
        .map(({ p }) => Math.round((p[0] - WALL) * 1000)),
    );
    const layers = [...new Set(at)].sort((a, b) => a - b);
    expect(layers.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < layers.length; i++)
      expect((layers[i] ?? 0) - (layers[i - 1] ?? 0)).toBeGreaterThanOrEqual(10);
  });

  it('is climbed by two steps', () => {
    for (const asset of [rts_barracks, rts_barracks_foundation, rts_barracks_foundation_rubble]) {
      const tops = new Set(
        points(part(asset, 'plinth'))
          .filter(({ p }) => p[0] > HALF_X + PLINTH_OUT + 0.1 && p[2] > 0.05)
          .map(({ p }) => p[2].toFixed(2)),
      );
      expect([...tops].sort()).toEqual([(PLINTH - 0.4).toFixed(2), (PLINTH - 0.2).toFixed(2)]);
    }
  });

  it('still fits the crowd view', () => {
    const c = compiled(rts_barracks, 2);
    const n = c.parts.reduce((s, p) => s + (p.mesh ? p.mesh.indices.length / 3 : 0), 0);
    expect(n).toBeLessThanOrEqual(800);
  });
});
