// Public API of @developerz.ai/ts23d/material: the shared trim-sheet layout, the procedural sheet
// painter, the material + nature libraries, `defineMaterial` for project materials, the texture
// graph DSL (`tex`), variants and weathering, palettes and engine shader sources.

export { materialsOfMesh } from './asset-materials.ts';
export { checkSheetFor, materialsOf, sheetFor, sheetWith } from './asset-sheet.ts';
export { CC0_MATERIALS, CC0_WOOD_PLANKS_GREY } from './cc0.ts';
export { CREATURE_MATERIALS } from './creature.ts';
export {
  builtinMaterialsOnly,
  defineMaterial,
  type MaterialInfo,
  materialGeneration,
  materialOf,
  materialSnapshot,
  resetMaterials,
  stripCredits,
  textureSources,
} from './define.ts';
export {
  type CellImage,
  DEFAULT_SHEET,
  type MaterialPainter,
  type MaterialSurface,
  type PaintedSheet,
  type PaintKit,
  paintTrimSheet,
  type SheetRecipe,
  type StripKind,
  type StripRecipe,
} from './generator.ts';
export { hasShippedBuiltins, paintedRegions, type SheetMaps } from './lazy-sheet.ts';
export { MATERIAL_LIBRARY } from './library.ts';
export { type LiveSheet, liveSheet } from './live-sheet.ts';
export { mappedOnto, mappedOntoCells } from './mapped.ts';
export type { MaterialDef } from './material-def.ts';
export { NATURE_LIBRARY } from './nature.ts';
export { SAND_RIPPLED } from './nature-ground.ts';
export { decodePng, type PngFailure, type Rgba } from './paint/decode-png.ts';
export { definePalette, hex, NATURAL, type Palette, palettes } from './palette.ts';
export { RAISED_MEAN, type Raise } from './raise.ts';
export { type Raises, raisedSheet, raisesFor, raisesOf } from './raised-sheet.ts';
export { CELL_ROWS, REGIONS, regionAt, regionsSampled, SHEET_CELLS } from './regions.ts';
export { godotShaderSource, type ShaderHints, threeMaterialSource } from './shader.ts';
export {
  CARD_ROUGH,
  STRAND_CELLS,
  STRAND_LAYOUT,
  type StrandKind,
  type StrandStrip,
  strandCells,
  strandPainter,
} from './strands.ts';
export {
  type BondOptions,
  type CellsOptions,
  type ColourField,
  type ColourInput,
  type EdgeWearOptions,
  type Input as TexInput,
  type MaterialGraph,
  type NoiseOptions,
  type ScalesOptions,
  type ScatterOptions,
  type Stamp,
  type Stop,
  type StrandsOptions,
  type StrataOptions,
  type TexContext,
  TexField,
  tex,
} from './tex/index.ts';
export {
  creditOf,
  provideTextures,
  type TextureCache,
  type TextureFile,
  type TextureSource,
} from './texture-source.ts';
export {
  type BuiltinStripId,
  CELLS,
  type CellId,
  CLASSIC_STRIPS,
  type ClassicStripId,
  CUSTOM_STRIP_SLOTS,
  type CustomStripId,
  cellRect,
  DECAL_CELLS,
  DEFAULT_SPAN,
  type DecalCellId,
  FOLIAGE_CELLS,
  type FoliageCellId,
  isFoliage,
  MATERIAL_STRIPS,
  type MaterialStripId,
  NATURE_STRIPS,
  type NatureStripId,
  STRIP_H,
  STRIP_ROWS,
  STRIPS,
  type StripId,
  spanOf,
  stripAtV,
  stripRect,
  stripRow,
  TRIM_SHEET_SIZE,
  type UvRect,
  VARIANTS,
  variantOf,
} from './trim-sheet.ts';
export { materialVariant, type WeatherOptions, weathered } from './variant.ts';
