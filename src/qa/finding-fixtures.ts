// The assets the gate tests break in one way each: a unit cube with ways to spoil it, a cabinet
// with a slot, and a hand that misses its wrist.

import {
  type AssetDefinition,
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
} from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';

export const c: [number, number, number] = [0.5, 0.5, 0.5];
export const cube = box({ size: [1, 1, 1], color: c });

export const build = (
  parts: ReadonlyArray<readonly [string, Mesh, Record<string, unknown>?]>,
  extra: Partial<AssetDefinition> = {},
): CompiledAsset =>
  compile(
    defineAsset({
      name: 'fixture',
      kind: 'prop',
      budget: { triangles: [9999, 9999, 9999] },
      build: (ctx) => {
        for (const [name, mesh, o] of parts) ctx.part(name, mesh, o);
      },
      ...extra,
    }),
  );

const good = build([['body', cube]]);
/** 'body' with `mesh` swapped in after compile: ctx.part refuses a broken one. */
export const swapped = (mesh: Mesh): CompiledAsset => ({
  ...good,
  parts: good.parts.map((p) => ({ ...p, mesh })),
});

/** The same mesh with its winding turned and its normals kept. */
export const flip = (m: Mesh): Mesh => {
  const indices = new Uint32Array(m.indices);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t + 1] ?? 0;
    indices[t + 1] = indices[t + 2] ?? 0;
    indices[t + 2] = a;
  }
  return { ...m, indices };
};

/** A closed 2 m cabinet whose door leaves a 1 cm slot under its header. */
export const cabinet = (): CompiledAsset =>
  build([
    ['floor', box({ size: [2, 2, 0.2], color: c })],
    ['roof', box({ size: [2, 2, 0.2], at: [0, 0, 1.8], color: c })],
    ['side_l', box({ size: [2, 0.2, 1.6], at: [0, 0.9, 0.2], color: c })],
    ['side_r', box({ size: [2, 0.2, 1.6], at: [0, -0.9, 0.2], color: c })],
    ['back', box({ size: [0.2, 2, 1.6], at: [-0.9, 0, 0.2], color: c })],
    ['door', box({ size: [0.05, 1.6, 1.59], color: c }), { at: [0.975, 0, 0.2] }],
  ]);

/** A hand that stops short of its forearm: the joint finds no contact. */
export const wrist = (): CompiledAsset =>
  compile(
    defineAsset({
      name: 'wrist',
      kind: 'character',
      budget: { triangles: [9999, 9999, 9999] },
      build(ctx) {
        const arm = cylinder({ radius: 0.04, length: 0.3, segments: 24, axis: 'x', color: c });
        ctx.part('forearm', arm, { at: [0.15, 0, 1] });
        ctx.part('hand_palm', box({ size: [0.1, 0.08, 0.08], at: [0.4, 0, 0.96], color: c }));
        ctx.joint('wrist', { from: 'forearm', to: 'hand', at: [0.3, 0, 1], axis: [1, 0, 0] });
      },
    }),
  );

/** The cube with a coordinate of vertex 1 thrown to `to`. */
export const thrown = (to: number) => (): CompiledAsset =>
  swapped({ ...cube, positions: cube.positions.map((v, i) => (i === 4 ? to : v)) });
