// The asset contract: what defineAsset takes (AssetDefinition), what build() receives
// (BuildContext), budgets, checks, glow, provenance, and the compiled result.

import type { Clip } from './clip.ts';
import type { Finishes, ResolvedFinish } from './finish.ts';
import type { HeroView } from './hero-view.ts';
import type { IntendedCrease, IntendedGap } from './intended.ts';
import type { MaterialUse } from './material-use.ts';
import type { Mesh } from './mesh.ts';
import type { NeuralReader } from './neural-ctx.ts';
import type { ResolvedSurfaceOptics, SurfaceOptics } from './optics.ts';
import type { PaintSet, PaintSlots, PaintVariants } from './paint.ts';
import type {
  EmitterOptions,
  Joint,
  JointOptions,
  Lod,
  Part,
  PartOptions,
  SocketOptions,
  UseOptions,
} from './part.ts';
import type { AssetPhysics } from './physics.ts';
import type { RealDimensions } from './real.ts';
import type { Rng } from './rng.ts';
import type { Armature, BoneOptions, LimitTolerance } from './skeleton.ts';
import type { TextureBudget } from './texture-set.ts';
import type { TuneSpec } from './tune.ts';
import type { WeatherCoverage } from './weather-coverage.ts';

export type { HeroView } from './hero-view.ts';
export type { IntendedCrease, IntendedGap } from './intended.ts';
export type { Measure, RealDimensions } from './real.ts';

/** What `build(ctx)` receives. Everything is added through it; what build returns is ignored. */
export interface BuildContext {
  /** 0 = hero detail, 1 = mid, 2 = far. Drop detail with it: `if (ctx.lod === 0) rivets(ctx)`. */
  readonly lod: Lod;
  /** The seed `rng` started from: the asset's own, or the one `ctx.use` gave this instance. */
  readonly seed: number;
  /** The only randomness allowed: same seed, same draws. `ctx.rng.fork('leaves')` per part. */
  readonly rng: Rng;
  /** The value for this LOD: `ctx.pick([24, 12, 6])` — segments, counts, sizes per detail level. */
  pick<T>(perLod: readonly [T, T, T]): T;
  /**
   * Add a named part: `ctx.part('lid', mesh, { at: [0, 0, 0.8], parent: 'crate' })`. The mesh is
   * modelled round its pivot; `at` puts the pivot in the parent's space, metres. Names are the
   * contract with the engine (`axle_*`, `door_*`, `rotor_*`): unique, snake_case. The part keeps
   * the mesh itself, so do not edit it afterwards.
   */
  part(name: string, mesh: Mesh | null, options?: PartOptions): void;
  /** An empty pivot that other parts parent to; add it before them. It may move (`motion`). */
  group(name: string, options?: PartOptions): void;
  /** Declare a particle source (smoke, steam, dust, muzzle…) as a named node. */
  emitter(name: string, options: EmitterOptions): void;
  /** Declare an attachment point (seat, mount, camera, audio, light…) as a named node. */
  socket(name: string, options: SocketOptions): void;
  /** Instance another asset inside this one, compiled at this LOD — the composition primitive. */
  use(asset: Asset, options: UseOptions): void;
  /** Declare where two parts connect (wrist, grip, peg); QA `joints` checks that they fit. */
  joint(name: string, options: JointOptions): void;
  /** Add a skeleton bone (asset frame, parent first); returns its name. ADR 013. */
  bone(name: string, options: BoneOptions): string;
  /** Record measured weathering coverage (passes/weather calls it): manifest + QA `weather`. */
  weathered(coverage: readonly WeatherCoverage[]): void;
  /** A `tune.params` value: the optimiser's trial, else the committed tune.json, else the default. */
  tuned(name: string): number;
  /**
   * A model output from the recipe's committed neural cache (ADR 014), or `null` on a miss: the
   * recipe then builds its CPU version. Never calls a model; `t3d neural run` fills the cache.
   */
  neural: NeuralReader;
}

/** What the asset may cost; `t3d build` fails above it. */
export interface Budget {
  /** Triangle ceiling for LOD0, LOD1 and LOD2; QA fails the build above it. */
  readonly triangles: readonly [number, number, number];
  /** Draw-call ceiling per LOD (integer ≥ 1); `t3d build` fails above it. Omitted: unchecked. */
  readonly draws?: number;
  /** Bone cap for a skinned asset, an integer ≥ 1; default 64 when it has a skeleton (ADR 013). */
  readonly bones?: number;
  /**
   * Opt-in LOD0 hero texture set: one extra material at this size (ADR 012), baked from the
   * asset's own fine field at `cell` metres (default 0.0015). Kinds that sculpt (creature) then
   * mesh a lighter LOD0 and leave the fine detail to the bake.
   */
  readonly heroTextures?: { readonly size: 1024 | 2048 | 4096; readonly cell?: number };
  /** Required when a part has `textures` (ADR 016): distinct set names and the largest map edge. */
  readonly textureSets?: TextureBudget;
}

/** One problem a recipe's own check found. QA turns these into findings named `check`. */
export interface CheckFinding {
  /** What is wrong, with the measured numbers. */
  readonly message: string;
  /** What to change. */
  readonly fix: string;
  /** The part it is about. */
  readonly part?: string;
}

/**
 * A recipe-declared assertion about its own geometry, run by the QA gate at every LOD:
 * "tracks clear the hull", "wheels never overlap", "left matches right". Plain functions —
 * build them with the helpers in /qa (`clear`, `touches`, `noOverlap`, `symmetric`) or write one.
 */
export type Check = (asset: CompiledAsset) => readonly CheckFinding[];

/**
 * Triangle budgets per class (LOD0 / LOD1 / LOD2): a starting point, measured on real recipes.
 * `budget: BUDGETS.vehicle` — raise one with a measured reason, never to hide a regression.
 */
export const BUDGETS = {
  prop: { triangles: [800, 300, 80] },
  detailedProp: { triangles: [5000, 1500, 300] },
  building: { triangles: [20000, 6000, 800] },
  vehicle: { triangles: [60000, 15000, 1000] },
  hero: { triangles: [150000, 40000, 2000] },
  tree: { triangles: [25000, 6000, 300] },
  scene: { triangles: [500000, 120000, 15000] },
} as const satisfies Record<string, Budget>;

/** A part set that emits light (lamp lenses, lit windows): an emissive material in the GLB. */
export interface Glow {
  /** Part names or globs: 'headlamp_*', 'window_*'. */
  readonly parts: readonly string[];
  /** Linear RGB 0..1 (`hex('#ffd9a0')`). Default warm white. */
  readonly color?: readonly [number, number, number];
  /** Brightness multiplier (KHR_materials_emissive_strength); 1 = plain glTF. Default 4. */
  readonly strength?: number;
}

/** Provenance written into every GLB: `asset.copyright` + an XMP packet. */
export interface AssetMeta {
  readonly description?: string;
  readonly sources?: readonly string[];
  /** SPDX id or licence URL, e.g. 'CC0-1.0', 'MIT'. */
  readonly license?: string;
  /** e.g. '© 2026 Jane Doe'. */
  readonly copyright?: string;
  readonly creators?: readonly string[];
}

/** What `defineAsset` takes. Required: `name`, `kind`, `budget`, `build`. */
export interface AssetDefinition {
  /** snake_case; the GLB file name and the root node. */
  readonly name: string;
  /**
   * What it is; QA and physics defaults follow it: 'prop', 'vehicle', 'building', 'structure',
   * 'terrain', 'scene' (the last four never move), 'character', 'creature' (grown joints, seams).
   */
  readonly kind: string;
  /** One line for the gallery and the GLB's provenance. */
  readonly description?: string;
  /** Where the numbers came from: spec sheets, rosters, drawings, photos. Required for `real`. */
  readonly sources?: readonly string[];
  /** Overall size and spec-sheet measures in metres, checked at LOD0 (±5%, measures ±2%). */
  readonly real?: RealDimensions;
  /** Search words for the gallery. */
  readonly tags?: readonly string[];
  /** What holds the asset up; 'water': it touches no ground (default 'ground'). */
  readonly medium?: 'ground' | 'water';
  /** Triangles per LOD, draws, bones, textures: a preset (`BUDGETS.prop`) or your own numbers. */
  readonly budget: Budget;
  /** Integer the asset's `ctx.rng` starts from; default 1. */
  readonly seed?: number;
  /** The recipe's own physical intent, enforced by QA: `checks: [touches('lamp', 'post')]`. */
  readonly checks?: readonly Check[];
  /** SPDX id or licence URL for the generated asset, e.g. 'CC0-1.0'. Written into the GLB. */
  readonly license?: string;
  /** e.g. '© 2026 Jane Doe'. */
  readonly copyright?: string;
  /** Names written into the GLB's provenance. */
  readonly creators?: readonly string[];
  /** Emissive part sets; `t3d build` writes them as glowing materials. */
  readonly glow?: readonly Glow[];
  /**
   * View-distance hints for the single-file GLB (MSFT_lod `MSFT_screencoverage`): the screen-height
   * fraction below which LOD0 → LOD1, LOD1 → LOD2, and LOD2 is culled (0 = never). Strictly
   * descending, 1 > a > b > c >= 0. Omitted: derived from the triangle counts and size.
   */
  readonly lodCoverage?: readonly [number, number, number];
  /**
   * Paint slots with their default colours: `{ body: '#84402d' }`. Parts join one with
   * `{ paint: 'body' }`; the GLB gives each slot its own material (baseColorFactor = the colour,
   * COLOR_0 = the part's colour ÷ it, so grime and wear survive). One extra draw per slot per pivot.
   * `{ team: { colour, wear: true } }`: bare steel, primer, rust and dust on its parts keep their
   * colour in every livery (core/paint-wear.ts).
   */
  readonly paint?: PaintSlots;
  /**
   * Switchable liveries (KHR_materials_variants): name → the slots it repaints,
   * `{ oxide_red: { body: '#74382a' } }`. No variant selected = `paint`.
   */
  readonly variants?: PaintVariants;
  /**
   * Named finishes for opaque parts (`{ finish: 'velvet' }`): sheen, anisotropy, iridescence,
   * clearcoat, specular → KHR_materials_* (extensionsUsed, never required). One material each.
   */
  readonly finishes?: Finishes;
  /** See-through surface overrides: `{ glass: { ior: 1.52, thickness: 0.004 } }`. */
  readonly optics?: SurfaceOptics;
  /** Openings that are meant to be there, so QA `gaps` skips them: vents, seams, clearance. */
  readonly gaps?: readonly IntendedGap[];
  /** Intended creases inside sculpted meshes, so QA `connections` skips them (organic kinds). */
  readonly creases?: readonly IntendedCrease[];
  /** Raised QA `deform` stretch per limited bone, for limits a kind generates (needs `why`). */
  readonly limitTolerances?: Readonly<Record<string, LimitTolerance>>;
  /** Rigid body, mass and collider defaults (`t3d build --physics`, docs/architecture/gltf-capabilities.md). */
  readonly physics?: AssetPhysics;
  /**
   * Art intent the readability checks measure (`assertArt`, `t3d critique` metrics,
   * docs/idea/16-art-as-text.md): `focal` part name(s) that must hold the highest value contrast;
   * `shape` language of the silhouette; `grounded` (luminance rises base → top; default on for
   * `character`/`creature`); `restShare` minimum calm surface share (default 0.25).
   */
  readonly art?: {
    readonly focal?: string | readonly string[];
    readonly shape?: 'aggressive' | 'friendly' | 'stable';
    readonly grounded?: boolean;
    readonly restShare?: number;
  };
  /**
   * Knobs `t3d tune` may turn and what it minimises (docs/idea/20-tuning.md). Read them with
   * `ctx.tuned('name')`; pass the committed file as `saved` so every build sees the same numbers.
   */
  readonly tune?: TuneSpec;
  /** Named baked keyframe clips on bones or parts (`walk`, `idle`); `run` is the parts' Motion. */
  readonly clips?: readonly Clip[];
  /** Default beauty camera (hero, review, critique): `{ azDeg, elDeg, fovDeg }` or `{ eye, target }`. */
  readonly hero?: HeroView;
  /**
   * Adds every part through `ctx`, once per LOD. Synchronous and repeatable: no await, no
   * Math.random, no clock; load files at the top of the module.
   */
  build(ctx: BuildContext): void;
}

export interface Asset extends AssetDefinition {
  readonly __ts23d: 'asset';
}

export interface CompiledAsset {
  readonly name: string;
  readonly kind: string;
  readonly lod: Lod;
  readonly medium?: AssetDefinition['medium'];
  readonly budget: Budget;
  readonly real: RealDimensions | null;
  readonly checks: readonly Check[];
  readonly parts: readonly Part[];
  /** Provenance carried from the definition (absent when the recipe declares none). */
  readonly meta?: AssetMeta;
  readonly glow?: readonly Glow[];
  readonly lodCoverage?: readonly [number, number, number];
  /** Paint slots + variants in linear RGB (absent when the recipe declares no paint). */
  readonly paintSet?: PaintSet;
  /** Declared finishes, linear RGB (absent when none). */
  readonly finishes?: Readonly<Record<string, ResolvedFinish>>;
  /** See-through surface overrides merged over the presets (absent when none). */
  readonly optics?: ResolvedSurfaceOptics;
  /** Set when compiled with `{ variant }`: vertex colours already show that livery (previews). */
  readonly variant?: string;
  /** Declared openings carried from the definition (QA `gaps`). */
  readonly gaps?: readonly IntendedGap[];
  /** Declared intended creases carried from the definition (QA `connections`). */
  readonly creases?: readonly IntendedCrease[];
  /** Declared connections (`ctx.joint`), in the asset's frame; QA `joints` checks the fit. */
  readonly joints?: readonly Joint[];
  /** Physics intent carried from the definition (absent when the recipe declares none). */
  readonly physics?: AssetPhysics;
  /** Measured weathering per target and effect (`weather(ctx, …)`); absent when none. */
  readonly weather?: readonly WeatherCoverage[];
  /** Bones from `ctx.bone` (and used children), validated; absent when none. */
  readonly skeleton?: Armature;
  /** Declared clips (and used children's, prefixed), validated; absent when none. */
  readonly clips?: readonly Clip[];
  /** Project materials the build mapped onto, one per custom sheet row; absent when none. */
  readonly materials?: readonly MaterialUse[];
  /** The definition's default beauty camera (absent when the recipe declares none). */
  readonly hero?: HeroView;
}
