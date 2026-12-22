// Parametric families: one build function, many assets. A variant is a name plus the parameters
// that differ — "T-34 1941 vs 1943 turret", "4-4-0 vs 2-6-0", "oak vs birch" — so a new model is a
// one-key change, not a copied file. Families extend families: `base.extend({...})` layers new
// defaults and can wrap the parent's build to add or replace detail.

import { type Asset, type AssetDefinition, type BuildContext, defineAsset } from './asset.ts';
import { Ts23dError } from './errors.ts';
import { show } from './units-check.ts';
import { isAssetKey } from './validate-asset.ts';

type Shared = Omit<AssetDefinition, 'name' | 'build'>;

/** What every variant shares (as in `defineAsset`), plus the parameters and the build. */
export interface FamilyDefinition<P extends object> extends Shared {
  /** Defaults for every parameter; variants override a subset. */
  readonly defaults: P;
  /**
   * As `defineAsset`'s build, with the defaults and the variant's overrides merged. Arrays and option
   * objects in `params` are this build's own copies: tell them apart by value, not by identity.
   */
  build(ctx: BuildContext, params: Readonly<P>): void;
}

export interface Variant<P> extends Partial<Shared> {
  /** snake_case; the asset's own name and GLB file name. */
  readonly name: string;
  /** Only the parameters that differ from `defaults`. */
  readonly params?: Partial<P>;
}

export interface Family<P extends object> {
  readonly defaults: Readonly<P>;
  /**
   * Make one asset of this family: `trees.variant({ name: 'oak', params: { height: 22 } })`. Any
   * other key (`real`, `budget`, `seed`…) replaces the family's.
   */
  variant(v: Variant<P>): Asset;
  /** Derive a family: new defaults (may add parameters) and optionally a build that wraps ours. */
  extend<Q extends object>(
    o: {
      readonly defaults: Q;
      readonly build?: (ctx: BuildContext, params: Readonly<P & Q>, base: () => void) => void;
    } & Partial<Shared>,
  ): Family<P & Q>;
}

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RECIPE_INVALID', { cause, fix });
};

/**
 * A parameter next to `params` instead of in it. A name inside `params` that has no default passes:
 * the type may declare it optional, and nothing at run time tells that from a slip (tsc does).
 */
function checkBeside(name: string, defaults: object, over: object): void {
  for (const [k, v] of Object.entries(over))
    if (!isAssetKey(k) && Object.hasOwn(defaults, k))
      invalid(
        `variant '${name}' sets the parameter '${k}' beside params`,
        `move it inside: params: { ${k}: ${show(v)} }`,
      );
}

/**
 * A copy of plain data: arrays, tuples and option objects, however nested. What is known by identity
 * stays itself: a function, a typed array, an object that holds one (a mesh, an asset), a class.
 */
function copyData<T>(value: T, made: Map<unknown, unknown>): T {
  if (typeof value !== 'object' || value === null) return value;
  const done = made.get(value);
  if (done !== undefined) return done as T;
  if (Array.isArray(value)) {
    const list: unknown[] = [];
    made.set(value, list);
    for (const v of value) list.push(copyData(v, made));
    return list as T;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  const thing = Object.values(value).some((v) => typeof v === 'function' || ArrayBuffer.isView(v));
  if (thing || (proto !== Object.prototype && proto !== null)) return value;
  const copy: Record<string, unknown> = {};
  made.set(value, copy);
  for (const [k, v] of Object.entries(value)) copy[k] = copyData(v, made);
  return copy as T;
}

/** The parameters with every value copied, so an edit of either side leaves the other as it was. */
function copyParams<P extends object>(params: P): P {
  const made = new Map<unknown, unknown>();
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) copy[k] = copyData(v, made);
  return copy as P;
}

/** One build function, many assets that differ by parameters: `defineFamily({ defaults, build })`. */
export function defineFamily<P extends object>(def: FamilyDefinition<P>): Family<P> {
  const { defaults, build, ...shared } = def;
  if (typeof defaults !== 'object' || defaults === null || typeof build !== 'function')
    invalid(
      `defineFamily got ${typeof build === 'function' ? 'no defaults' : 'no build function'}`,
      'give both: defineFamily({ kind, budget, defaults: { width: 1 }, build(ctx, p) { … } })',
    );
  return {
    defaults,
    variant: (v) => {
      if (typeof v?.name !== 'string')
        invalid(
          'family.variant needs a name',
          "write variant({ name: 'crate_open', params: { lid: false } })",
        );
      const { name, params, ...over } = v;
      checkBeside(name, defaults, over);
      // What the variant is made of is settled here, and each build gets its own copy: a build that
      // sets p.open or sorts p.sizes must not change the next LOD.
      const own = copyParams<P>({ ...defaults, ...params });
      return defineAsset({ ...shared, ...over, name, build: (ctx) => build(ctx, copyParams(own)) });
    },
    extend: ({ defaults: more, build: wrap, ...over }) =>
      defineFamily<P & typeof more>({
        ...shared,
        ...over,
        defaults: { ...defaults, ...more },
        build: (ctx, p) => (wrap ? wrap(ctx, p, () => build(ctx, p)) : build(ctx, p)),
      }),
  };
}
