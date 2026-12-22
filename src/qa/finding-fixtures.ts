// The asset the finding-code tests break in one way per gate: a unit cube, and ways to spoil it.

import {
  type AssetDefinition,
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';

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

/** The same mesh inside out. */
export const flip = (m: Mesh): Mesh => {
  const indices = new Uint32Array(m.indices);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t + 1] ?? 0;
    indices[t + 1] = indices[t + 2] ?? 0;
    indices[t + 2] = a;
  }
  return { ...m, indices };
};
