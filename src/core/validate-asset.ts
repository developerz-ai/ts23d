// Definition and option checks: a recipe input that cannot produce a valid asset fails at
// defineAsset / compile with T3D_RECIPE_INVALID + fix, instead of building wrong geometry.

import type { AssetDefinition } from './definition.ts';
import { Ts23dError } from './errors.ts';
import { checkHeroView } from './hero-view.ts';
import type { Lod, Part } from './part.ts';
import { checkSeed } from './rng.ts';
import { checkKeys, type Keys } from './suggest.ts';
import {
  checkTextureSet,
  sameTextureSet,
  TEXTURE_SIZES,
  type TextureBudget,
  type TextureSet,
  textureInvalid,
} from './texture-set.ts';
import { show } from './units-check.ts';
import { checkDeclared } from './validate-declared.ts';
import { NAME, snakeCase } from './validate-part.ts';
import { checkReal, positive } from './validate-real.ts';

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

const ASSET: Keys<AssetDefinition & { __ts23d: 'asset' }> = {
  name: true,
  kind: true,
  budget: true,
  build: true,
  description: true,
  sources: true,
  real: true,
  tags: true,
  medium: true,
  seed: true,
  checks: true,
  license: true,
  copyright: true,
  creators: true,
  glow: true,
  lodCoverage: true,
  paint: true,
  variants: true,
  finishes: true,
  optics: true,
  gaps: true,
  creases: true,
  limitTolerances: true,
  physics: true,
  art: true,
  tune: true,
  clips: true,
  hero: true,
  // A spread asset (`defineAsset({ ...crate, seed: 2 })`) brings its brand along.
  __ts23d: true,
};
/** True for an option of `defineAsset` (a family's own parameters are anything else). */
export const isAssetKey = (key: string): boolean => Object.hasOwn(ASSET, key);
const ASSET_MEANT = {
  generate: 'build',
  render: 'build',
  create: 'build',
  parts: 'build(ctx) adds the parts: ctx.part(name, mesh, options)',
  measures: 'measures go inside real: real: { length, width, height, measures: […] }',
  dimensions: 'real',
  size: 'real',
  triangles: 'budget: { triangles: [5000, 1500, 300] }',
  colors: 'paint',
  colours: 'paint',
  palette: 'paint',
  materials: 'finishes',
  animations: 'clips',
  author: 'creators',
  source: 'sources',
};
const LISTS = [
  'sources',
  'tags',
  'creators',
  'checks',
  'glow',
  'gaps',
  'creases',
  'clips',
] as const;

/** Every definition-time check: known keys, name, build, budget, seed, real size and measures. */
export function checkAsset(def: AssetDefinition): void {
  if (typeof def !== 'object' || def === null)
    invalid(
      `defineAsset got ${show(def)}`,
      "pass the definition: defineAsset({ name: 'crate', kind: 'prop', budget: BUDGETS.prop, build(ctx) { … } })",
    );
  if (typeof def.name !== 'string' || !NAME.test(def.name))
    invalid(
      `asset name '${def.name}' is not snake_case`,
      `rename it to ${snakeCase(def.name) || '[a-z][a-z0-9_]*'} — it becomes the GLB file name and the root node`,
    );
  const name = def.name;
  checkKeys(`'${name}'`, def, ASSET, ASSET_MEANT);
  if (typeof def.build !== 'function')
    invalid(
      `'${name}' has no build function`,
      "add one: build(ctx) { ctx.part('hull', box({ size, color })); }",
    );
  if (typeof def.kind !== 'string' || def.kind === '')
    invalid(
      `'${name}' has no kind`,
      "say what it is: kind: 'prop', 'vehicle', 'building', 'character', 'creature', 'scene'…: QA and physics defaults follow it",
    );
  for (const k of LISTS)
    if (def[k] !== undefined && !Array.isArray(def[k]))
      invalid(`'${name}' ${k} is ${show(def[k])}, not a list`, `write an array: ${k}: […]`);
  const check = (def.checks ?? []).findIndex((c) => typeof c !== 'function');
  if (check >= 0)
    invalid(
      `'${name}' checks[${check}] is ${show(def.checks?.[check])}, not a check`,
      "call a helper of /qa (checks: [touches('lamp', 'post')]) or pass a function (asset) => findings",
    );
  if (def.medium !== undefined && def.medium !== 'ground' && def.medium !== 'water')
    invalid(`'${name}' medium '${String(def.medium)}' is unknown`, "use 'ground' or 'water'");
  const tris = def.budget?.triangles;
  if (!Array.isArray(tris) || tris.length !== 3 || !tris.every(positive))
    invalid(
      `'${name}' has no budget with three positive triangle ceilings`,
      'declare one: budget: BUDGETS.prop, or budget: { triangles: [5000, 1500, 300] }',
    );
  // A LOD may cost a little more than the one before; more than double at the far end is reversed.
  if ((tris[2] ?? 0) > 2 * (tris[0] ?? 0))
    invalid(
      `'${name}' budget.triangles [${tris.join(', ')}] rises with the LOD`,
      'LOD0 comes first and is the most detailed: [5000, 1500, 300]',
    );
  const draws = def.budget.draws;
  if (draws !== undefined && !(Number.isInteger(draws) && draws >= 1))
    invalid(
      `'${name}' budget.draws ${draws} is not an integer ≥ 1`,
      'use e.g. draws: 4, or omit it',
    );
  checkTextureBudget(name, def.budget.textureSets);
  if (def.seed !== undefined) checkSeed(def.seed, `'${name}' seed`);
  if (def.hero !== undefined) checkHeroView(name, def.hero);
  if (def.real) checkReal(name, def.real);
  checkDeclared(name, def);
}

/** `compile(asset, { lod, seed })`: known options, a LOD that exists and an integer seed. */
export function checkCompileOptions(name: string, lod: number, seed: number): asserts lod is Lod {
  if (lod !== 0 && lod !== 1 && lod !== 2)
    invalid(`compile('${name}') with lod ${lod}`, 'pass lod 0, 1 or 2 (LOD0 is the most detailed)');
  checkSeed(seed, `compile('${name}') seed`);
}

const DECLARE = 'declare budget.textureSets: { count: 1, size: 2048 }';

/** `budget.textureSets`: an integer count ≥ 1 and a size of 1024, 2048 or 4096. */
function checkTextureBudget(asset: string, b: TextureBudget | undefined): void {
  if (b === undefined) return;
  const sized = (TEXTURE_SIZES as readonly number[]).includes(b?.size);
  if (!(Number.isInteger(b?.count) && b.count >= 1 && sized))
    textureInvalid(
      `'${asset}' budget.textureSets is ${JSON.stringify(b)}`,
      `${DECLARE} (count: integer ≥ 1; size: ${TEXTURE_SIZES.join(', ')})`,
    );
}

/**
 * Textured parts (ADR 016) are opt-in, counted and plain: each has a mesh, is opaque or cutout
 * with no paint or finish, its set passes `checkTextureSet` under the declared size, one name
 * means one set of bytes, and the distinct names fit `budget.textureSets.count`.
 */
export function checkTexturedParts(
  asset: string,
  parts: readonly Part[],
  budget: TextureBudget | undefined,
): void {
  const sets = new Map<string, { readonly set: TextureSet; readonly alpha: boolean }>();
  for (const p of parts) {
    const set = p.textures;
    if (set === undefined) continue;
    const where = `part '${p.name}' in '${asset}'`;
    const drop = (what: string, option: string, why: string): never =>
      textureInvalid(`${where} has textures and ${what}`, `drop \`${option}\` from it: ${why}`);
    if (!p.mesh) drop('no mesh', 'textures', 'a group draws nothing; set it on the meshed parts');
    if (p.surface && p.surface !== 'cutout')
      drop(`surface '${p.surface}'`, 'surface', 'a textured part is opaque or cutout');
    if (p.paint !== undefined)
      drop(`paint '${p.paint}'`, 'paint', 'its colour comes from the albedo map');
    if (p.finish !== undefined)
      drop(`finish '${p.finish}'`, 'finish', 'its shading comes from the ORM map or factors');
    if (!budget)
      textureInvalid(`${where} has textures but '${asset}' declares no budget for them`, DECLARE);
    const known = sets.get(set.name);
    if (known && !sameTextureSet(known.set, set))
      textureInvalid(
        `${where} uses texture set '${set.name}' with other maps or factors than an earlier part`,
        'share one TextureSet value between the parts, or give the second set its own name',
      );
    const alpha = known?.alpha ?? checkTextureSet(where, set, budget.size).alpha;
    if (!known) sets.set(set.name, { set, alpha });
    if (p.surface === 'cutout' && !alpha)
      textureInvalid(
        `${where} is cutout but the albedo of '${set.name}' has no alpha channel`,
        "bake the albedo as RGBA (alpha = the mask), or drop `surface: 'cutout'`",
      );
  }
  if (budget && sets.size > budget.count)
    textureInvalid(
      `'${asset}' carries ${sets.size} texture sets (${[...sets.keys()].join(', ')}), budget.textureSets.count is ${budget.count}`,
      `bake the parts into ${budget.count} set(s) (one atlas), or raise count to ${sets.size} with a reason: each set is a material and a draw per pivot`,
    );
}
