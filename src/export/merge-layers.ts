// The layers a pivot's geometry splits into when it merges (merge-pivots.ts): one per material, so
// materials never mix in a primitive. Opaque trim-sheet geometry, then each see-through surface, glow
// rule, paint slot, finish and texture set in use.

import {
  type CompiledAsset,
  type Part,
  type Surface,
  type TextureSet,
  textureSetsOf,
} from '../core/index.ts';

const SURFACES: readonly Surface[] = ['cutout', 'glass', 'translucent', 'ice', 'liquid', 'jelly'];

/** One bucket of a pivot's geometry: its key and what the merged part carries for it. */
export interface Layer {
  readonly key: string;
  readonly props: Pick<Part, 'surface' | 'paint' | 'finish' | 'textures'>;
  /** Index of its glow rule. */
  readonly glow?: number;
}

const texLayer = (set: TextureSet, cutout: boolean): string =>
  `${cutout ? 'cutout_' : ''}tex_${set.name}`;

/** Key of the layer `p` is in; `glow` is the index of the rule that lights it, −1 for none. */
export function layerOf(p: Part, glow: number): string {
  // A texture set wins over everything (core allows it no paint or finish, and it has no emissive
  // map to glow with); glow wins over paint (a lit lens keeps its emissive material).
  if (p.textures) return texLayer(p.textures, p.surface === 'cutout');
  if (glow >= 0) return `glow_${glow}`;
  if (p.surface) return p.surface;
  if (p.paint !== undefined) return `paint_${p.paint}`;
  return p.finish !== undefined ? `finish_${p.finish}` : 'opaque';
}

/** Every layer of `asset`, in the order a pivot's children are written; `sets` are opaque ones. */
export function layersIn(asset: CompiledAsset, glows: number): { all: Layer[]; sets: Layer[] } {
  const used = <T>(of: (p: Part) => T | undefined): T[] =>
    [...new Set(asset.parts.flatMap((p) => of(p) ?? []))].sort();
  const textured = [...textureSetsOf(asset.parts)]
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((set) => ({
      whole: { key: texLayer(set, false), props: { textures: set } },
      cutout: { key: texLayer(set, true), props: { textures: set, surface: 'cutout' as const } },
    }));
  const all: Layer[] = [
    { key: 'opaque', props: {} },
    ...SURFACES.map((surface) => ({ key: surface, props: { surface } })),
    ...Array.from({ length: glows }, (_, g) => ({ key: `glow_${g}`, props: {}, glow: g })),
    ...used((p) => p.paint).map((paint) => ({ key: `paint_${paint}`, props: { paint } })),
    ...used((p) => p.finish).map((finish) => ({ key: `finish_${finish}`, props: { finish } })),
    ...textured.flatMap(({ whole, cutout }) => [whole, cutout]),
  ];
  return { all, sets: textured.map((t) => t.whole) };
}
