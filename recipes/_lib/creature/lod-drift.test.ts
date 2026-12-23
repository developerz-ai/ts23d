// lod-drift.ts: no drift from itself, and a patch of another colour is found where it is.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import { drift } from './lod-drift.ts';

/** A block a metre long, its rear third in `rear`. */
const block = (rear: Vec3) =>
  compile(
    defineAsset({
      name: 'drift_block',
      kind: 'prop',
      description: 'a block in two colours',
      tags: [],
      license: 'CC0-1.0',
      budget: { triangles: [500, 500, 500] },
      build(ctx) {
        const b = new MeshBuilder();
        const [Y, Z] = [0.2, 0.5];
        for (const [x0, x1, color] of [
          [-0.5, -0.17, rear],
          [-0.17, 0.5, [0.3, 0.3, 0.3] as Vec3],
        ] as const)
          for (const side of [1, -1]) {
            const p = ([x, z]: readonly [number, number]): number =>
              b.vertex({ p: [x, Y * side, z], n: [0, side, 0], uv: [0, 0], color });
            const [a, c, d, e] = [p([x0, 0]), p([x1, 0]), p([x1, Z]), p([x0, Z])];
            if (side > 0) b.quad(a, e, d, c);
            else b.quad(a, c, d, e);
          }
        ctx.part('block', b.build());
      },
    }),
  );

describe('drift', () => {
  const near = block([0.3, 0.3, 0.3]);

  it('is nothing between an asset and itself, over squares enough to say so', () => {
    const d = drift(near, near);
    expect(d.squares).toBeGreaterThan(20);
    expect(d.worst).toBe(0);
  });

  it('finds the third that went pale, which the mean hides', () => {
    const d = drift(near, block([0.5, 0.45, 0.4]));
    expect(d.worst).toBeGreaterThan(8);
    expect(d.mean).toBeLessThan(d.worst / 2);
    const side = d.at.filter((s) => s.view === -90);
    const pale = side.filter((s) => s.dE > 5);
    // Seen from −Y the tail end lies left.
    expect(pale.length).toBeGreaterThan(3);
    expect(Math.max(...pale.map((s) => s.x))).toBeLessThan(
      Math.max(...side.filter((s) => s.dE < 1).map((s) => s.x)),
    );
    for (const s of pale) expect(s.l[1]).toBeGreaterThan(s.l[0]);
  });
});
