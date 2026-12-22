// The DSL's root: an asset is a TypeScript function that builds named parts into a scene.
// Code, not JSON — loops, helpers and composition are the point (docs/decisions/002).

import { guardedBuild } from './build-guard.ts';
import { checkClips } from './clip.ts';
import type {
  Asset,
  AssetDefinition,
  AssetMeta,
  BuildContext,
  CompiledAsset,
} from './definition.ts';
import { Ts23dError } from './errors.ts';
import { checkFinishedParts, finishesOf } from './finish.ts';
import { jointOf } from './joint.ts';
import { withTolerances } from './limit-tolerance.ts';
import { trackMaterials } from './material-use.ts';
import { neuralReader } from './neural-ctx.ts';
import { opticsOf } from './optics.ts';
import { checkPaintedParts, paintSetOf, repaint, settlePaintWear } from './paint.ts';
import type { Lod } from './part.ts';
import { createRng, forkSeed } from './rng.ts';
import { Scene } from './scene.ts';
import { checkSelectors } from './selector-check.ts';
import { boneOf, checkBoneBudget, checkSkeleton } from './skeleton.ts';
import { checkKeys, type Keys } from './suggest.ts';
import { checkTune, type TunedValues, tunedReader } from './tune.ts';
import { show } from './units-check.ts';
import { checkAsset, checkCompileOptions, checkTexturedParts } from './validate-asset.ts';
import { checkEmitter, checkSocket } from './validate-node.ts';
import { checkUse } from './validate-part.ts';

export * from './definition.ts';
export * from './finish.ts';
export * from './optics.ts';
export * from './paint.ts';
export * from './part.ts';
export * from './tune.ts';
export { ROOT_PART } from './validate-part.ts';
export { checkTolerance, TOLERANCE } from './validate-real.ts';
export type { WeatherCoverage } from './weather-coverage.ts';

/**
 * An asset: a name, a kind, a triangle budget and a `build(ctx)` that adds named parts.
 * `export const crate = defineAsset({ name: 'crate', kind: 'prop', budget: BUDGETS.prop,
 * build(ctx) { ctx.part('box', box({ size: [1, 1, 1], color: hex('#7a5530') })); } });`
 */
export function defineAsset(def: AssetDefinition): Asset {
  checkAsset(def);
  if (def.tune) checkTune(def.name, def.tune);
  return { ...def, __ts23d: 'asset' };
}

export const isAsset = (value: unknown): value is Asset =>
  typeof value === 'object' &&
  value !== null &&
  (value as { __ts23d?: unknown }).__ts23d === 'asset';

export interface CompileOptions {
  /** Default 0, the most detailed. */
  readonly lod?: Lod;
  /** Default: the asset's own seed, else 1. */
  readonly seed?: number;
  /** Preview one livery: painted vertex colours show variant `name` (renders, not GLB export). */
  readonly variant?: string;
  /** Trial values for `tune.params` (the optimiser); beat the committed tune.json. */
  readonly tuned?: TunedValues;
}

const OPTIONS: Keys<CompileOptions> = { lod: true, seed: true, variant: true, tuned: true };

/** Run the asset's build at one LOD: its parts, joints, clips and declarations, checked. */
export function compile(asset: Asset, options: CompileOptions = {}): CompiledAsset {
  if (!isAsset(asset))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `compile() got ${asset === undefined ? 'undefined' : 'something defineAsset did not make'}`,
      fix: "pass what defineAsset({ … }) or family.variant({ name: 'x' }) returns",
    });
  checkKeys(`compile('${asset.name}')`, options, OPTIONS, { LOD: 'lod', level: 'lod' });
  const lod = options.lod ?? 0;
  const seed = options.seed ?? asset.seed ?? 1;
  checkCompileOptions(asset.name, lod, seed);
  const paintSet = paintSetOf(asset.name, asset.paint, asset.variants);
  const finishes = finishesOf(asset.name, asset.finishes);
  const optics = opticsOf(asset.name, asset.optics);
  const scene = new Scene(asset.name, {
    paint: paintSet?.paint ?? {},
    finishes: finishes ?? {},
  });
  const { parts, joints, bones, weather, declared: used } = scene;
  const ctx: BuildContext = {
    lod,
    seed,
    rng: createRng(seed),
    tuned: tunedReader(asset.name, asset.tune, options.tuned),
    neural: neuralReader(asset.name),
    pick: (perLod) => {
      if (!Array.isArray(perLod) || perLod.length !== 3)
        throw new Ts23dError('T3D_RECIPE_INVALID', {
          cause: `ctx.pick in '${asset.name}' got ${Array.isArray(perLod) ? `${perLod.length} values` : show(perLod)}, not one per LOD`,
          fix: 'pass one array of three, LOD0 first: ctx.pick([24, 12, 6])',
        });
      return perLod[lod];
    },
    part: (name, mesh, o) => scene.add(name, mesh, o),
    group: (name, o) => scene.add(name, null, o),
    emitter: (name, o) => {
      checkEmitter(asset.name, name, o);
      const { at, parent, ...emitter } = o;
      // A sound source rides `audio` so particle readers (extras, the gallery) never see it.
      scene.node(name, at, parent, emitter.kind === 'sound' ? { audio: emitter } : { emitter });
    },
    socket: (name, o) => {
      checkSocket(asset.name, name, o);
      const { at, parent, ...socket } = o;
      scene.node(name, at, parent, { socket });
    },
    use: (child, o) => {
      checkUse(asset.name, child, o);
      // Own seed, else the child's, else a stream forked by prefix: siblings and parent never share.
      const own = o.seed ?? child.seed ?? forkSeed(seed, o.prefix);
      scene.use(compile(child, { lod, seed: own }), o);
    },
    joint: (name, o) => scene.joint(jointOf(asset.name, name, o)),
    bone: (name, o) => scene.bone(boneOf(asset.name, name, o)),
    weathered: (coverage) => {
      if (!Array.isArray(coverage))
        throw new Ts23dError('T3D_RECIPE_INVALID', {
          cause: `ctx.weathered got ${show(coverage)}, not a list of measured coverage`,
          fix: 'do not call it yourself: weather(ctx, meshes, { … }) wears the mesh and records it',
        });
      weather.push(...coverage);
    },
  };
  const { uses } = trackMaterials(`asset '${asset.name}'`, () =>
    guardedBuild(asset, ctx, scene.ledger, () => parts.size > 0),
  );
  scene.close();
  const built = settlePaintWear([...parts.values()], paintSet);
  checkPaintedParts(asset.name, built, paintSet);
  checkFinishedParts(asset.name, built, finishes);
  checkTexturedParts(asset.name, built, asset.budget.textureSets);
  const declared = withTolerances(asset.name, [...bones.values()], asset.limitTolerances);
  const skeleton = bones.size ? checkSkeleton(asset.name, { bones: declared }) : null;
  if (skeleton) checkBoneBudget(asset.name, skeleton.bones.length, asset.budget.bones);
  const clips = checkClips(asset.name, [...(asset.clips ?? []), ...scene.clips], {
    bone: bones,
    part: parts,
  });
  const variant = options.variant;
  const glow = [...(asset.glow ?? []), ...used.flatMap((d) => d.glow)];
  const gaps = [...(asset.gaps ?? []), ...used.flatMap((d) => d.gaps)];
  if (lod === 0) checkSelectors({ name: asset.name, glow, gaps }, built);
  const creases = [...(asset.creases ?? []), ...used.flatMap((d) => d.creases)];
  return {
    name: asset.name,
    kind: asset.kind,
    lod,
    ...(asset.medium ? { medium: asset.medium } : {}),
    budget: asset.budget,
    real: asset.real ?? null,
    checks: [...(asset.checks ?? []), ...used.flatMap((d) => d.checks)],
    parts: variant === undefined ? built : repaint(asset.name, built, paintSet, variant),
    ...metaOf(asset),
    ...(glow.length ? { glow } : {}),
    ...(asset.lodCoverage ? { lodCoverage: asset.lodCoverage } : {}),
    ...(paintSet ? { paintSet } : {}),
    ...(finishes ? { finishes } : {}),
    ...(optics ? { optics } : {}),
    ...(variant !== undefined ? { variant } : {}),
    ...(gaps.length ? { gaps } : {}),
    ...(creases.length ? { creases } : {}),
    ...(joints.size ? { joints: [...joints.values()] } : {}),
    ...(asset.physics ? { physics: asset.physics } : {}),
    ...(weather.length ? { weather } : {}),
    ...(skeleton ? { skeleton } : {}),
    ...(clips.length ? { clips } : {}),
    ...(uses.length ? { materials: uses } : {}),
    ...(asset.hero ? { hero: asset.hero } : {}),
  };
}

function metaOf(a: Asset): { meta?: AssetMeta } {
  const meta: AssetMeta = {
    ...(a.description ? { description: a.description } : {}),
    ...(a.sources?.length ? { sources: a.sources } : {}),
    ...(a.license ? { license: a.license } : {}),
    ...(a.copyright ? { copyright: a.copyright } : {}),
    ...(a.creators?.length ? { creators: a.creators } : {}),
  };
  return Object.keys(meta).length ? { meta } : {};
}
