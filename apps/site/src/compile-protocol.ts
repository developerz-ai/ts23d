// Messages between the page and the compile worker. Types only.

import type { AssetManifest, CompiledAsset } from '@developerz.ai/ts23d';
import type { Footprint } from './diorama.ts';

export type Lod = 0 | 1 | 2;

/** What holds an asset up, when the recipe declares it. */
export type Medium = NonNullable<CompiledAsset['medium']>;

/** A hybrid's committed model outputs: its recipe folder and the published key directories. */
export interface NeuralRef {
  readonly recipe: string;
  /** URLs ending in `/`, each holding record.json and its outputs. */
  readonly dirs: readonly string[];
}

/**
 * What to compile: a recipe by asset name and entry file under recipes/ (the worker imports just
 * that module; with `neural`, the model outputs it reads), or a diorama base.
 */
export type Target =
  | {
      readonly kind: 'recipe';
      readonly name: string;
      readonly file: string;
      readonly neural?: NeuralRef;
    }
  | { readonly kind: 'diorama'; readonly name: string; readonly footprint: Footprint };

export interface BuildRequest {
  readonly target: Target;
  readonly lod: Lod;
  readonly keepParts?: boolean;
  /** Bake the `rest` + `run` clips. Default true. */
  readonly animations?: boolean;
}

/** One row of the parts list: a named node of the exported GLB (glb-export.ts). */
export interface PartInfo {
  readonly name: string;
  readonly parent: string | null;
  readonly triangles: number;
  readonly motion: string | null;
  readonly emitter: string | null;
}

export interface BuildResult {
  readonly glb: Uint8Array;
  readonly triangles: number;
  /** The recipe's triangle budget at this LOD (0 for a diorama). */
  readonly budget: number;
  readonly ms: number;
  /** The GLB's named nodes (merged pivots, layers, emitters), parents first. */
  readonly parts: readonly PartInfo[];
  /** The project materials it maps onto, and the regions of the trim sheet it samples: what its
   *  sheet is painted with. None: every part has textures of its own. */
  readonly materials: readonly string[];
  readonly regions: readonly number[];
  /** Built when the site was published, not here (ready-made.ts); `ms` is what it took there. */
  readonly ahead?: boolean;
  readonly medium?: Medium;
  /** Mass from volume × density, for recipes that declare `physics` (kg, centre of mass). */
  readonly mass?: { readonly kg: number; readonly centre: readonly number[] };
}

/** Plain-data asset metadata: what the page shows without importing a recipe. */
export interface AssetInfo {
  readonly name: string;
  readonly kind: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly budget: { readonly triangles: readonly [number, number, number] };
}

export interface CatalogEntry {
  readonly asset: AssetInfo;
  /** Path under recipes/, e.g. `t34/t34.ts`. */
  readonly file: string;
  readonly family: string | null;
}

/** The CLI's manifest.json, minus QA (never run in the browser) and file paths. */
export type Manifest = Omit<AssetManifest, 'qa' | 'files'>;

/** Sheet resolutions the library paints. */
export type SheetSize = 512 | 1024 | 2048;

/** The painted trim sheet: RGBA bytes per map, size × size. */
export interface Sheet {
  readonly size: number;
  readonly albedo: Uint8Array;
  readonly normal: Uint8Array;
  readonly orm: Uint8Array;
}

export type Ask =
  | { readonly request: BuildRequest }
  /** The assets of these recipe entry modules. */
  | { readonly list: readonly string[] }
  | { readonly manifest: string; readonly file: string }
  /**
   * The painted trim sheet at `size` px square (the library default when omitted): the built-in
   * strips plus the project materials the asset of `of` maps onto (each asset has its own sheet;
   * the worker compiles it when it has not yet, unless its `materials` and `regions` are told).
   * Without `of`: the built-ins only, all of them.
   */
  | {
      readonly sheet: true;
      readonly size?: SheetSize;
      readonly of?: BuildRequest;
      readonly materials?: readonly string[];
      readonly regions?: readonly number[];
    };

export type Answer = BuildResult | readonly CatalogEntry[] | Manifest | Sheet;

export type WorkerIn = { readonly id: number } & Ask;
export type WorkerOut =
  | { readonly id: number; readonly ok: true; readonly answer: Answer }
  | { readonly id: number; readonly ok: false; readonly error: string };
