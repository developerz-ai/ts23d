// Scratches and oil lie on the leg's plates. Failure first: as patches laid by eye they hung over the edge of
// a plate, or bridged the cut-outs and the hoses, and read as slivers of metal in the air.

import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { rayHit } from '../_lib/finish/field.ts';
import { block, COLOR, grimy } from './kit.ts';
import { SHIN, shin, THIGH, thigh } from './leg.ts';
import { PROUD, scratches, weep } from './use.ts';

/** Corners of the marks on the outer face, `face` metres from the middle. */
const marks = (m: Mesh, face: number): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i < m.positions.length; i += 3)
    if (Math.abs((m.positions[i + 1] ?? 0) - face - PROUD) < 1e-5)
      out.push([m.positions[i] ?? 0, m.positions[i + 2] ?? 0]);
  return out;
};

describe('what use leaves on the legs', () => {
  for (const [name, bone, face] of [
    ['thigh', thigh, THIGH.y + THIGH.thick / 2],
    ['shin', shin, SHIN.y + SHIN.thick / 2],
  ] as const)
    it(`lies on the plate of the ${name}, all of it`, () => {
      const worn = bone(0);
      const all = marks(worn, face);
      expect(all.length).toBeGreaterThan(150);
      // Straight through the mark from the outside: the plate is there, a hair behind it.
      const behind = all.map(([x, z]) => rayHit(worn, [x, face + PROUD / 2, z], [0, -1, 0])?.[1]);
      expect(behind.filter((y) => y === undefined || Math.abs(y - face) > 1e-4)).toEqual([]);
    });

  // Failure first: wedges of one black from edge to edge, each like the next.
  it('lets oil fade out into the paint at both sides and at its foot, no two runs alike', () => {
    const lod = 0;
    const plate = block([0.4, 0.02, 0.4], [0, 0, 0], { color: COLOR.body, lod, worn: 0 });
    const run = weep({ bone: plate, y: 0.01 }, [0, 0.15], [0, -0.15], 0.03, 7);
    const red = (i: number): number => run.colors[i] ?? 0;
    const paint = COLOR.body[0];
    const feet: number[] = [];
    for (const s of [1, -1]) {
      const ids = Array.from({ length: run.positions.length / 3 }, (_, v) => v * 3).filter(
        (i) => (run.positions[i + 1] ?? 0) * s > 0,
      );
      const foot = Math.min(...ids.map((i) => run.positions[i + 2] ?? 0));
      feet.push(foot);
      const last = ids.filter((i) => Math.abs((run.positions[i + 2] ?? 0) - foot) < 1e-6);
      for (const i of last) expect(red(i)).toBeCloseTo(paint, 2);
      expect(Math.min(...ids.map(red))).toBeLessThan(paint * 0.5);
    }
    expect(Math.abs((feet[0] ?? 0) - (feet[1] ?? 0))).toBeGreaterThan(0.005);
  });

  it('skips what is in front of the plate and what is not there', () => {
    const lod = 0;
    const plate = block([0.2, 0.02, 0.2], [0, 0, 0], { color: COLOR.body, lod, worn: 0 });
    const swath = { x: [-0.3, 0.3], z: [-0.3, 0.3], count: 60 } as const;
    const laid = scratches({ bone: plate, y: 0.01 }, swath, 5);
    const xs = laid.flatMap((m) => Array.from(m.positions).filter((_, i) => i % 3 !== 1));
    expect(xs.length).toBeGreaterThan(0);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(0.1);
  });
});

describe('sun and dust', () => {
  const lod = 1;
  const top = (m: Mesh): number[] => {
    for (let i = 0; i < m.normals.length; i += 3)
      if ((m.normals[i + 2] ?? 0) > 0.9) return Array.from(m.colors.slice(i, i + 3));
    return [];
  };
  const cube = (dirt?: ReturnType<typeof grimy>): Mesh =>
    block([1, 1, 1], [0, 0, 0], { color: COLOR.body, lod, ...(dirt ? { dirt } : {}) });

  it('fade the paint that looks up, and leave what stands upright', () => {
    const [r = 0, g = 0, b = 0] = top(cube());
    const [pr, pg, pb] = COLOR.body;
    expect(b / r).toBeGreaterThan((pb / pr) * 1.5);
    expect(g).toBeGreaterThan(pg);
    const upright = cube().normals.findIndex((v, i) => i % 3 === 0 && v > 0.9);
    expect(cube().colors[upright]).toBeCloseTo(pr, 5);
  });

  it('settle on a lid high above the mud', () => {
    expect(top(cube(grimy(3, 3.2, 0.3)))).not.toEqual(top(cube()));
  });
});
