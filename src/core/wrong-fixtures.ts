// Fixtures for the wrong-recipe tests: a unit block, an asset round a build, and what a mistake
// prints ('none' when it is accepted). A raw TypeError is rethrown: an author must never see one.

import { compile, defineAsset } from './asset.ts';
import type { Asset, AssetDefinition, BuildContext } from './definition.ts';
import { isTs23dError } from './errors.ts';
import { type Mesh, MeshBuilder } from './mesh.ts';
import type { Vec3 } from './vec.ts';

/** A flat unit square standing at `at`, facing up. */
export function tile(at: Vec3 = [0, 0, 0]): Mesh {
  const b = new MeshBuilder();
  const corner = (x: number, y: number): number =>
    b.vertex({
      p: [at[0] + x, at[1] + y, at[2]],
      n: [0, 0, 1],
      uv: [x, y],
      color: [0.5, 0.4, 0.3],
    });
  const [a, c, d, e] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
  return b.quad(a, c, d, e).build();
}

/** `code: cause | fix`, or 'none'. */
export function said(f: () => unknown): string {
  try {
    f();
  } catch (e) {
    if (isTs23dError(e)) return `${e.message} | ${e.fix}`;
    throw e;
  }
  return 'none';
}

/**
 * A build as an agent might write it: without tsc, so any option can be anything. The context is
 * typed loosely on purpose; a wrong recipe does not typecheck.
 */
export type LooseContext = {
  readonly [K in keyof BuildContext]: (...args: readonly unknown[]) => unknown;
};
export const probe = (build: (ctx: LooseContext) => unknown, over: object = {}): Asset =>
  defineAsset({
    name: 'probe',
    kind: 'prop',
    budget: { triangles: [100, 50, 10] },
    build: build as unknown as AssetDefinition['build'],
    ...over,
  });

/** What compiling such a build says. */
export const wrong = (build: (ctx: LooseContext) => unknown, over: object = {}): string =>
  said(() => compile(probe(build, over)));
