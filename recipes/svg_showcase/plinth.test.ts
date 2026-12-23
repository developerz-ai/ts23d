// The plinth's veneers are single leaves, and the car's bare wood lies on its body. Failure first: walnut
// broke into blocks where the oak strip's floor boards end, and paint knocked off in squares.

import { expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { LANES, LONG_BOARDS } from '../_lib/wood/long-boards.ts';
import { PLINTH } from './plinth.ts';
import { knocks, svg_showcase, toyCar } from './svg_showcase.ts';

const plinth = (lod: 0 | 1 | 2): Mesh => {
  const m = compiled(svg_showcase, lod).parts.find((p) => p.name === 'plinth')?.mesh;
  if (!m) throw new Error('no plinth');
  return m;
};

for (const lod of [0, 1, 2] as const)
  it(`LOD${lod}: the front veneer is one leaf from end to end, inside one lane of the strip`, () => {
    const m = plinth(lod);
    const r = stripRect(LONG_BOARDS);
    const front: number[] = [];
    for (let v = 0; v < m.positions.length / 3; v++)
      if (Math.abs((m.positions[v * 3] ?? 0) - PLINTH[0] / 2 - 0.0005) < 1e-6) {
        const f = ((m.uvs[v * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0);
        if (f >= 0 && f <= 1) front.push(f);
      }
    expect(front.length).toBeGreaterThanOrEqual(4);
    // The usable part of a row, an eighth of padding off either side, holds the lanes.
    const lane = front.map((f) => ((f - 1 / 8) / (3 / 4)) * LANES);
    expect(Math.max(...lane) - Math.min(...lane)).toBeLessThanOrEqual(1 + 1e-6);
  });

it('the bare wood lies a hair over the body, near its edges, and takes little of it', () => {
  const { body } = toyCar(0.0075, 0);
  const bare = knocks(body);
  if (!bare) throw new Error('nothing knocked off');
  const zs = Array.from(bare.positions).filter((_, i) => i % 3 === 2);
  expect(Math.min(...zs)).toBeGreaterThan(-0.002);
  const area = (m: Mesh): number => {
    let sum = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = (m.indices[t + k] ?? 0) * 3;
        return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
      });
      if (!a || !b || !c) continue;
      const [e, f] = [b, c].map((p) => p.map((x, k) => x - (a[k] ?? 0)));
      const [ex = 0, ey = 0, ez = 0] = e ?? [];
      const [fx = 0, fy = 0, fz = 0] = f ?? [];
      sum += dmath.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx) / 2;
    }
    return sum;
  };
  expect(area(bare) / area(body)).toBeWithin(0.002, 0.03);
});
