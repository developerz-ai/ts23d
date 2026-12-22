// defineModelCreature: a creature asset that is model-first with the code creature as its CPU
// fallback. `model(ctx)` returns the imported Blender-steps output (modelChain, or importModel on
// bytes) or null on a cache miss; then `creature(ctx, spec)` builds as before. Clips depend on
// which one built (the fitted skeleton is only known inside `build`), and core reads an asset's
// `clips` and `creases` after its build: the clip list starts as the plan's, the crease list as
// the model body's, and each build points both at its own (lazy-list.ts), so a compile always sees
// the clips and creases of the body it built.

import type {
  Asset,
  AssetDefinition,
  BuildContext,
  Check,
  Clip,
  IntendedCrease,
} from '../core/index.ts';
import { defineAsset } from '../core/index.ts';
import type { ImportedModel } from '../neural/index.ts';
import { type CreatureInfo, type CreatureOptions, creature, creaturePlan } from './creature.ts';
import { balanced, foreShareCheck } from './creature-biology.ts';
import { creatureClips } from './creature-clips.ts';
import { creatureCreases } from './creature-creases.ts';
import type { CreatureSpec } from './creature-spec.ts';
import { lazyList, liveList } from './lazy-list.ts';
import {
  type ModelBodyInfo,
  type ModelBodyOptions,
  modelBody,
  modelBodyName,
} from './model-body.ts';
import type { ChainedModel } from './model-chain.ts';

export interface ModelCreatureDefinition extends Omit<AssetDefinition, 'kind' | 'build' | 'clips'> {
  readonly spec: CreatureSpec;
  /** The code creature's options (the fallback) and its part prefix for both. */
  readonly options?: CreatureOptions;
  /** The model for this build, or null: build the code creature. */
  readonly model: (ctx: BuildContext) => ImportedModel | ChainedModel | null;
  readonly body?: Pick<
    ModelBodyOptions,
    'name' | 'clips' | 'drop' | 'symmetric' | 'joints' | 'extra'
  >;
  /** Extra clips on either body (must only name bones both have). */
  readonly clips?: readonly Clip[];
  /** Extra parts after the body; `info` says which one was built. */
  readonly extra?: (
    ctx: BuildContext,
    info: { readonly model: ModelBodyInfo } | { readonly creature: CreatureInfo },
  ) => void;
}

/** True when the compiled asset carries a model body (a textured part). */
const modelBuilt = (a: Parameters<Check>[0]): boolean => a.parts.some((x) => x.textures);

export function defineModelCreature(d: ModelCreatureDefinition): Asset {
  const { spec, options, model, body, extra, clips: more = [], ...rest } = d;
  const prefix = options?.prefix ?? '';
  const { bones } = creaturePlan(spec);
  // (Clips and creases are made when it compiles: a recipe's import only names the animal. They
  // follow the body last built, so the asset holds lists that read the current one.)
  const coded = lazyList(() => creatureClips(bones, spec, prefix));
  let clips: readonly Clip[] = lazyList(() => [...coded, ...more]);
  // Balance and fore share judge the code creature's sculpted masses; a model body is judged by
  // QA `model` (ground contact, skeleton inside the mesh).
  const codeOnly =
    (c: Check): Check =>
    (a) =>
      modelBuilt(a) ? [] : c(a);
  // The model's surface is its own (fur relief, folds): nothing on it is a seam of ours. Declared
  // only while the model body is built, so it never excuses the code creature's part of that name.
  const surface: IntendedCrease = {
    name: 'model_surface',
    part: body?.name ?? modelBodyName(spec, prefix),
    at: [0, 0, spec.height / 2],
    radius: 2 * Math.max(spec.length, spec.height),
    why: "model-built surface (ADR 016): its relief is the model's, not two code forms pushed together",
  };
  const folds = lazyList(() => creatureCreases(spec, prefix));
  const declared = (modelled: boolean): readonly IntendedCrease[] =>
    lazyList(() => [...folds, ...(modelled ? [surface] : []), ...(d.creases ?? [])]);
  let creases = declared(true);
  return defineAsset({
    ...rest,
    kind: 'creature',
    creases: liveList(() => creases),
    checks: [...[balanced, ...foreShareCheck(spec, bones)].map(codeOnly), ...(d.checks ?? [])],
    art: d.art ?? { grounded: true },
    clips: liveList(() => clips),
    build(ctx) {
      const got = model(ctx);
      creases = declared(got !== null);
      if (got) {
        const info = modelBody(ctx, { model: got, spec, prefix, ...body });
        clips = [...info.clips, ...more];
        extra?.(ctx, { model: info });
      } else {
        clips = lazyList(() => [...coded, ...more]);
        const info = creature(ctx, spec, options);
        extra?.(ctx, { creature: info });
      }
    },
  });
}
