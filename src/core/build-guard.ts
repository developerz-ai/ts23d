// Runs one recipe's build() and refuses what cannot give the same asset twice, or any asset at
// all: ambient randomness, an async build, assets that use each other in a circle, a mesh that is
// returned instead of added.

import type { Asset, BuildContext } from './definition.ts';
import { Ts23dError } from './errors.ts';
import type { Mesh } from './mesh.ts';
import { type MeshLedger, meshStamp, vouch } from './mesh-check.ts';
import { withoutRandom } from './seal-random.ts';

/**
 * An asset inside itself this many times over never stops. Once is no proof: it may use itself with
 * a smaller seed and end there.
 */
const MAX_SELF = 64;
/** Node's stack holds some 780 nested empty builds (Bun's 3300) and fewer real ones: stop before it. */
const MAX_NESTING = 500;
/** The assets being built, outermost first. */
const building: { readonly asset: Asset; readonly ledger: MeshLedger }[] = [];

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

function checkNesting(asset: Asset): void {
  const times = building.filter((b) => b.asset === asset).length;
  if (times >= MAX_SELF) {
    const chain = building.slice(building.findLastIndex((b) => b.asset === asset));
    invalid(
      `ctx.use goes in a circle: ${[...chain.map((b) => b.asset.name), asset.name].join(' → ')}`,
      'an asset cannot contain itself: move what the two share into a third asset that uses neither',
    );
  }
  if (building.length >= MAX_NESTING)
    invalid(
      `ctx.use is nested ${MAX_NESTING} deep at '${asset.name}'`,
      'a build that makes a new asset and uses it never ends: count down and stop at 0; place a long chain side by side in one asset',
    );
}

const sealed = (): never => {
  throw new Ts23dError('T3D_AMBIENT_RANDOM', {
    cause: `the build of '${building.at(-1)?.asset.name}' calls Math.random, so it gives another asset every time`,
    fix: "draw from the seeded stream: ctx.rng.next(), ctx.rng.range(min, max), ctx.rng.fork('leaves')",
  });
};

/** What build() returned is ignored, so refuse the two returns that lose geometry. */
function checkResult(asset: string, out: unknown, added: boolean): void {
  if (typeof out !== 'object' || out === null) return;
  if ('then' in out && typeof out.then === 'function') {
    // The refusal below is the news; what the lost half of the build throws later is noise.
    Promise.resolve(out).catch(() => {});
    invalid(
      `the build of '${asset}' is async: every part added after its first await is lost`,
      'make build synchronous: load files at the top of the module (await outside defineAsset) and use the result inside',
    );
  }
  const first: unknown = Array.isArray(out) ? out[0] : out;
  if (!added && typeof first === 'object' && first !== null && 'positions' in first)
    invalid(
      `the build of '${asset}' returns a mesh and adds no part`,
      "name it and add it: ctx.part('hull', mesh); what build returns is ignored",
    );
}

/**
 * `owner` keeps `mesh` and hands the same one out each time: it must still be what it was, inside a
 * build and outside one. Read once per build: `settle` compares it again when the build is over.
 */
export function lendMesh(owner: string, mesh: Mesh): void {
  const ledger = building.at(-1)?.ledger;
  if (ledger?.has(mesh)) return;
  vouch(mesh, meshStamp(mesh), owner);
  ledger?.hold(mesh);
}

/** Runs `asset.build(ctx)`; `added` says afterwards whether the build added any mesh. */
export function guardedBuild(
  asset: Asset,
  ctx: BuildContext,
  ledger: MeshLedger,
  added: () => boolean,
): void {
  checkNesting(asset);
  building.push({ asset, ledger });
  let out: unknown;
  try {
    out = withoutRandom(sealed, () => asset.build(ctx));
  } finally {
    building.pop();
  }
  checkResult(asset.name, out, added());
  ledger.settle();
}
