// The hall from afar. Failure first: at LOD2 it was a bare shell, without the timber, the stone courses,
// the round window and the beacons one knows it by.

import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, type Mesh, triangleCount } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { HALL_PLAN } from '../_lib/rts/hall-plan.ts';
import { farHall } from './far-hall.ts';
import { rts_faction } from './rts_faction.ts';

const [near, far] = [compiled(rts_faction, 0), compiled(rts_faction, 2)];
const mesh = (c: CompiledAsset, name: string): Mesh => {
  const m = c.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no '${name}'`);
  return m;
};
/** The box round a mesh as [min x, y, z, max x, y, z], m. */
const extent = (m: Mesh): number[] => {
  const axis = (k: number): number[] =>
    Array.from({ length: m.positions.length / 3 }, (_, v) => m.positions[v * 3 + k] ?? 0);
  return [
    ...[0, 1, 2].map((k) => Math.min(...axis(k))),
    ...[0, 1, 2].map((k) => Math.max(...axis(k))),
  ];
};

describe('the far hall', () => {
  for (const name of ['pilasters', 'window_frames', 'oculus_ring', 'beacon_l', 'beacon_r'])
    it(`has its ${name} where the near one has them`, () => {
      const [a, b] = [extent(mesh(near, `hall_${name}`)), extent(mesh(far, `hall_${name}`))];
      a.forEach((v, k) => {
        expect(Math.abs(v - (b[k] ?? Infinity))).toBeLessThan(0.45);
      });
    });

  it('has its gable frame and its round window once: the hall draws them', () => {
    expect(Object.keys(farHall())).not.toContain('gable_frame');
    const bars = extent(farHall()['oculus_ring'] ?? mesh(far, 'none'));
    // Of the round window the bars alone, in front of the light the hall has there.
    expect((farHall()['oculus_ring']?.indices.length ?? 0) / 3).toBe(4);
    expect(bars[3] ?? 0).toBeGreaterThan(0);
  });

  it('shows its light in front of its walls: no pane is behind the stone', () => {
    const hall = farHall();
    const front = (name: string): number => extent(hall[name] ?? mesh(far, 'none'))[3] ?? 0;
    expect(front('far_lights')).toBeGreaterThan(HALL_PLAN.half.x + HALL_PLAN.wall / 2 + 0.01);
    expect(front('window_frames')).toBeGreaterThan(front('far_lights') + 0.01);
  });

  it('shows the stones of the hall itself, not a second skin over them', () => {
    // (The hall's far walls were bare, and the scene laid 60 triangles of brick over them.)
    expect(Object.keys(farHall())).not.toContain('far_stone');
    for (const name of ['hall_walls', 'hall_tower_l', 'hall_tower_r'])
      expect(
        mesh(far, name)
          .mapped?.map(({ id }) => id)
          .join(),
      ).toMatch(/warden_(ashlar|drum)/);
  });

  it('is paid out of the scene, which gives the hall more than a figure in it', () => {
    const cost = (is: (name: string) => boolean): number =>
      far.parts.reduce((s, p) => s + (p.mesh && is(p.name) ? triangleCount(p.mesh) : 0), 0);
    expect(cost(() => true)).toBeLessThanOrEqual(4600);
    const figure = cost((n) => n.startsWith('warden_0'));
    expect(figure).toBeGreaterThan(300);
    expect(cost((n) => n.startsWith('hall_'))).toBeGreaterThan(2 * figure);
  });
});
