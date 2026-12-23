// A bust built only as far as a test looks (not exported): its skin and clothes are emitted first,
// and what comes after them (hair by the card, brows, eyes, the plinth) is most of a build.

import { type Asset, type BuildContext, compile, type Lod, type Mesh } from '@developerz.ai/ts23d';

/** The parts of `asset` at `lod` as its build emits them, up to the last of `names`. */
export function builtUntil(
  asset: Asset,
  lod: Lod,
  names: readonly string[],
): ReadonlyMap<string, Mesh> {
  const got = new Map<string, Mesh>();
  const enough = new Error('every part asked for is built');
  const until = (ctx: BuildContext): BuildContext =>
    new Proxy(ctx, {
      get: (c, key) => {
        const own = Reflect.get(c, key) as unknown;
        if (key !== 'part') return typeof own === 'function' ? own.bind(c) : own;
        return (...args: Parameters<BuildContext['part']>) => {
          const [part, mesh] = args;
          c.part(...args);
          if (mesh) got.set(part, mesh);
          if (names.every((n) => got.has(n))) throw enough;
        };
      },
    });
  try {
    compile({ ...asset, build: (ctx) => asset.build(until(ctx)) }, { lod });
  } catch (e) {
    if (e !== enough) throw e;
  }
  const missing = names.filter((n) => !got.has(n));
  if (missing.length > 0) throw new Error(`${asset.name} has no ${missing.join(', ')}`);
  return got;
}
