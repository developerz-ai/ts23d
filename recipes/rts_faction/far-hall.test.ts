// The hall from afar. Failure first: at LOD2 it was a bare shell, without the timber, the stone courses,
// the round window and the beacons one knows it by.

import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, type Mesh, stripRect, triangleCount } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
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

  it('shows its light in front of its stone: no pane is behind the wall that is drawn for it', () => {
    const hall = farHall();
    const front = (name: string): number => extent(hall[name] ?? mesh(far, 'none'))[3] ?? 0;
    expect(front('far_lights')).toBeGreaterThan(front('far_stone') + 0.01);
    expect(front('window_frames')).toBeGreaterThan(front('far_lights') + 0.01);
  });

  it('is laid in courses of half a metre, as its blocks are', () => {
    const stone = farHall()['far_stone'];
    if (!stone) throw new Error('no stone');
    const r = stripRect('brick');
    // Six courses to a row of the strip.
    const { positions: P, uvs, indices } = stone;
    let seen = 0;
    for (let t = 0; t < indices.length; t += 3)
      for (const [i, j] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ] as const) {
        const [a, b] = [indices[t + i] ?? 0, indices[t + j] ?? 0];
        const rise = Math.abs((P[a * 3 + 2] ?? 0) - (P[b * 3 + 2] ?? 0));
        if (rise < 0.4) continue;
        const rows = Math.abs((uvs[a * 2 + 1] ?? 0) - (uvs[b * 2 + 1] ?? 0)) / (r.v1 - r.v0);
        expect(rise / (6 * rows)).toBeCloseTo(0.5, 2);
        seen++;
      }
    expect(seen).toBeGreaterThan(40);
  });

  it('is paid out of the scene, which gives the hall more than a figure in it', () => {
    const cost = (is: (name: string) => boolean): number =>
      far.parts.reduce((s, p) => s + (p.mesh && is(p.name) ? triangleCount(p.mesh) : 0), 0);
    expect(cost(() => true)).toBeLessThanOrEqual(4600);
    expect(cost((n) => n.startsWith('hall_'))).toBeGreaterThan(850);
  });
});
