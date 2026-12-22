// Runs one recipe's build() and refuses what cannot give the same asset twice, or any asset at
// all: ambient randomness, an async build, assets that use each other in a circle, a mesh that is
// returned instead of added.

import type { Asset, BuildContext } from './definition.ts';
import { Ts23dError } from './errors.ts';
import type { Mesh } from './mesh.ts';
import { type MeshLedger, meshStamp } from './mesh-check.ts';
import { withoutRandom } from './seal-random.ts';

/** `ctx.use` nested this deep is a circle: real scenes nest three or four times. */
const MAX_NESTING = 32;
/** The assets being built, outermost first. */
const building: { readonly name: string; readonly ledger: MeshLedger }[] = [];

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

function checkNesting(asset: string): void {
  if (building.length < MAX_NESTING) return;
  const names = building.map((b) => b.name);
  const from = names.lastIndexOf(asset);
  invalid(
    from >= 0
      ? `ctx.use goes in a circle: ${[...names.slice(from), asset].join(' → ')}`
      : `ctx.use is nested ${MAX_NESTING} deep at '${asset}'`,
    'an asset cannot contain itself: move what the two share into a third asset that uses neither',
  );
}

const sealed = (): never => {
  throw new Ts23dError('T3D_AMBIENT_RANDOM', {
    cause: `the build of '${building.at(-1)?.name}' calls Math.random, so it gives another asset every time`,
    fix: "draw from the seeded stream: ctx.rng.next(), ctx.rng.range(min, max), ctx.rng.fork('leaves')",
  });
};

/** What build() returned is ignored, so refuse the two returns that lose geometry. */
function checkResult(asset: string, out: unknown, added: boolean): void {
  if (typeof out !== 'object' || out === null) return;
  if ('then' in out && typeof out.then === 'function')
    invalid(
      `the build of '${asset}' is async: every part added after its first await is lost`,
      'make build synchronous: load files at the top of the module (await outside defineAsset) and use the result inside',
    );
  const first: unknown = Array.isArray(out) ? out[0] : out;
  if (!added && typeof first === 'object' && first !== null && 'positions' in first)
    invalid(
      `the build of '${asset}' returns a mesh and adds no part`,
      "name it and add it: ctx.part('hull', mesh); what build returns is ignored",
    );
}

/** The running build borrows `mesh` from `owner`, who will hand out the same one again. */
export function lendMesh(owner: string, mesh: Mesh): void {
  const ledger = building.at(-1)?.ledger;
  // Stamped once per build: `settle` compares it again when the build is over.
  if (ledger && !ledger.has(mesh)) ledger.hold(mesh, meshStamp(mesh), owner);
}

/** Runs `asset.build(ctx)`; `added` says afterwards whether the build added any part. */
export function guardedBuild(
  asset: Asset,
  ctx: BuildContext,
  ledger: MeshLedger,
  added: () => boolean,
): void {
  checkNesting(asset.name);
  building.push({ name: asset.name, ledger });
  let out: unknown;
  try {
    out = withoutRandom(sealed, () => asset.build(ctx));
  } finally {
    building.pop();
  }
  checkResult(asset.name, out, added());
  ledger.settle();
}
