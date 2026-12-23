// `t3d critique`: the scored-review pack a vision agent judges before an asset counts as done.
//   <out>/<asset>/critique/{hero,sheet,raking,raking_detail,lods}.png refs.md rubric.md
//   {silhouette,value,detail}.png (measured art metrics) critique.template.json
// hero.png and sheet.png are byte-identical to what `bun run shots` commits, so the hashes the
// agent copies into critique.json bind its scores to the images that ship. calibrated.json holds
// the measured metric vector and the calibrated scores, printed beside the committed claim.

import { dirname, join, relative, resolve } from 'node:path';
import { type Asset, type CompiledAsset, encodePng, type Lod } from '../core/index.ts';
import { DEFAULT_SHEET, sheetFor } from '../material/index.ts';
import {
  ART_RENDER,
  type ArtMetrics,
  BOUND_RENDERS,
  type CalibratedScore,
  calibratedScore,
  checkRefFile,
  critiqueTemplate,
  detailHeatmap,
  GOLDEN,
  INFLATION_TOLERANCE,
  type MetricVector,
  measureArt,
  metricVector,
  PANEL_INFLATION_TOLERANCE,
  type RefGaps,
  type RgbaImage,
  referenceLinks,
  refGaps,
  refsMarkdown,
  rubricMarkdown,
  runLodQa,
  runQa,
  silhouetteStrip,
  VECTOR_RENDER,
  valueMap,
} from '../qa/index.ts';
import {
  type BeautyOptions,
  type BeautyRender,
  cameraFor,
  contactSheet,
  detailWindows,
  HERO_PATH,
  lodStrip,
  pathHeroThreaded,
  previewSheet,
  renderBeauty,
} from '../render/index.ts';
import type { Args } from './args.ts';
import { compileOnce } from './compile-cache.ts';
import type { RenderResult } from './render-cmds.ts';
import { type SheetSource, sheetOf } from './run-sheets.ts';
import { outDir, writeWhole } from './write-file.ts';

export const sha256 = (b: Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(b).digest('hex');

const tris = (a: CompiledAsset): number =>
  a.parts.reduce((s, p) => s + (p.mesh ? p.mesh.indices.length / 3 : 0), 0);

/**
 * Raking light without a light override: the studio key sits 50° camera-left at 55° elevation, so
 * a camera at −115° (behind-left, low) puts the sun at −165°, 15° off the plane of the −Y side —
 * grazing it at ~81° incidence, the angle that turns rivets, seams and plates into shadow lines.
 */
export const RAKING = { azDeg: -115, elDeg: 8 } as const;

/** Measured art metrics + their pictures (the same numbers `assertArt` reports). */
export function artImages(
  asset: Asset,
  lod0: CompiledAsset,
  lod2: CompiledAsset,
  o: BeautyOptions,
): { metrics: ArtMetrics; images: [string, Uint8Array][] } {
  // The full 3/4 shot at the fixed metrics size: no zoom window, whatever the pack was asked for.
  const { window: _zoom, ...full } = o;
  const bo: BeautyOptions = { ...full, ...ART_RENDER };
  const { metrics, maps } = measureArt({
    lod0,
    lod2,
    beauty: renderBeauty(lod0, bo),
    camera: cameraFor(lod0, bo),
    ...(asset.art ? { art: asset.art } : {}),
  });
  const png = (i: RgbaImage): Uint8Array => encodePng(i.width, i.height, i.rgba);
  return {
    metrics,
    images: [
      ['silhouette.png', png(silhouetteStrip(maps))],
      ['value.png', png(valueMap(maps, metrics.focal.declared))],
      ['detail.png', png(detailHeatmap(maps))],
    ],
  };
}

/**
 * Images of the pack, name → PNG bytes. hero/sheet match the committed out/ byte for byte.
 * `look`: the sheet to render with, or the recipe to paint the asset's own from (D299).
 */
export function critiqueImages(
  asset: Asset,
  options: BeautyOptions,
  look?: SheetSource,
): { images: Map<string, Uint8Array>; lods: CompiledAsset[]; metrics: ArtMetrics } {
  const lods = ([0, 1, 2] as Lod[]).map((lod) => compileOnce(asset, { lod }));
  const lod0 = lods[0] ?? compileOnce(asset);
  const lod2 = lods[2] ?? lod0;
  const lod1 = lods[1] ?? lod0;
  const o = look ? { ...options, sheet: sheetOf(look, lod0) } : options;
  // Images that draw a farther LOD need a sheet painted for it too: it may map a material
  // LOD0 does not (a bust's far hair cards), which a LOD0-only sheet refuses (D528).
  const both = look ? { ...options, sheet: sheetOf(look, [lod0, lod1, lod2]) } : options;
  const images = new Map<string, Uint8Array>();
  const hero = renderBeauty(lod0, o);
  images.set('hero.png', encodePng(hero.width, hero.height, hero.rgba));
  images.set('sheet.png', contactSheet(lod0, { far: lod2, sheet: previewSheet([lod0, lod2]) }));
  const rake = { ...o, ...RAKING };
  const raking = renderBeauty(lod0, rake);
  images.set('raking.png', encodePng(raking.width, raking.height, raking.rgba));
  const w = detailWindows(raking.detail)[0];
  if (w) {
    const r = renderBeauty(lod0, { ...rake, window: { ...w, zoom: 2.5 } });
    images.set('raking_detail.png', encodePng(r.width, r.height, r.rgba));
  }
  const k = Math.min(1, (o.width ?? 1600) / 800);
  images.set(
    'lods.png',
    lodStrip([lod0, lod1, lod2], {
      ...both,
      width: Math.max(16, Math.round(800 * k)),
      height: Math.max(16, Math.round(600 * k)),
    }),
  );
  const art = artImages(asset, lod0, lod2, both);
  for (const [n, b] of art.images) images.set(n, b);
  return { images, lods, metrics: art.metrics };
}

/** sha256 of the committed bound renders in recipes/<name>/out/<asset>/ (absent files omitted). */
export async function committedHashes(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of BOUND_RENDERS) {
    const file = Bun.file(join(dir, f));
    if (await file.exists()) out[f] = sha256(new Uint8Array(await file.arrayBuffer()));
  }
  return out;
}

/**
 * The metric vector the calibration is fitted on: LOD0 rendered at VECTOR_RENDER on a 1024² trim
 * sheet painted for this call (golden set, CLI and gate measure exactly the same way).
 */
export function measureVector(lod0: CompiledAsset): MetricVector {
  return metricVector(lod0, vectorImage(lod0));
}

/** The VECTOR_RENDER beauty image of LOD0 (what measureVector measures). */
export function vectorImage(lod0: CompiledAsset): BeautyRender {
  const sheet = sheetFor(lod0, { ...DEFAULT_SHEET, size: 1024 });
  return renderBeauty(lod0, { ...VECTOR_RENDER, sheet });
}

export interface Calibrated {
  readonly vector: MetricVector;
  /** Reference-photo gaps, when the recipe folder has ref.json. */
  readonly ref?: RefGaps;
  readonly score: CalibratedScore;
}

/** Measure LOD0 (+ ref.json in `recipeDir`, when present) and predict its calibrated scores. */
export async function measureCalibrated(
  lod0: CompiledAsset,
  recipeDir: string,
): Promise<Calibrated> {
  const img = vectorImage(lod0);
  const vector = metricVector(lod0, img);
  const rf = Bun.file(join(recipeDir, 'ref.json'));
  const ref = (await rf.exists()) ? refGaps(lod0, img, checkRefFile(await rf.json())) : undefined;
  return { vector, ...(ref ? { ref } : {}), score: calibratedScore(vector, GOLDEN, ref) };
}

/** How far a claim may sit over the calibrated score: wider for a blind agent panel. */
export const inflationTolerance = (reviewer: unknown): number =>
  reviewer === 'agent-panel' ? PANEL_INFLATION_TOLERANCE : INFLATION_TOLERANCE;

/** calibrated.json + the claimed-vs-predicted line and, when inflated, a warning. */
async function calibrated(
  lod0: CompiledAsset,
  recipeDir: string,
  dir: string,
): Promise<{
  file: string;
  line: string;
  inflated?: { code: string; message: string; fix: string };
}> {
  const { vector, ref, score } = await measureCalibrated(lod0, recipeDir);
  const cj = Bun.file(join(recipeDir, 'out', lod0.name, 'critique.json'));
  // An unparsable critique.json is the recipes gate's finding; here it simply claims nothing.
  const raw: unknown = (await cj.exists()) ? await cj.json().catch(() => null) : null;
  const { overall: claimed, reviewer } = (raw ?? {}) as { overall?: unknown; reviewer?: unknown };
  const tolerance = inflationTolerance(reviewer);
  const file = join(dir, 'calibrated.json');
  const doc = { asset: lod0.name, ...score, vector, ...(ref ? { ref } : {}) };
  await writeWhole(file, `${JSON.stringify(doc, null, 2)}\n`);
  const weakest = Object.entries(score.scores)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3)
    .map(([c, v]) => `${c} ${v}`)
    .join(', ');
  const line = `${lod0.name}: calibrated ${score.overall} / 10 · claimed ${typeof claimed === 'number' ? claimed : 'none'} · weakest ${weakest}`;
  if (typeof claimed !== 'number' || claimed - score.overall <= tolerance) return { file, line };
  return {
    file,
    line,
    inflated: {
      code: 'T3D_CRITIQUE_INFLATED',
      message: `claimed ${claimed} (${String(reviewer)}) is more than ${tolerance} over the calibrated ${score.overall}`,
      fix: 'score what the renders show (bun run golden brief <recipe> runs a blind panel), or improve the asset',
    },
  };
}

export async function critiqueOne(
  asset: Asset,
  recipe: string,
  args: Args,
  look: SheetSource,
): Promise<RenderResult> {
  const dir = await outDir(args.out, asset.name, 'critique');
  const { images, lods, metrics } = critiqueImages(asset, args.render, look);
  const lod0 = lods[0] ?? compileOnce(asset);
  const sheet = sheetOf(look, lod0);
  // The bound hero is the committed one: path traced at the shots setting (render/path/).
  images.set('hero.png', await pathHeroThreaded(lod0, { ...args.render, ...HERO_PATH, sheet }));
  const renders = Object.fromEntries([...images].map(([n, b]) => [n, sha256(b)]));
  const dossier = join(dirname(resolve(recipe)), 'README.md');
  const hasDossier = await Bun.file(dossier).exists();
  const links = hasDossier ? referenceLinks(await Bun.file(dossier).text()) : [];
  const committed = await committedHashes(join(dirname(resolve(recipe)), 'out', asset.name));
  const drift = BOUND_RENDERS.filter((f) => committed[f] !== renders[f]);
  const qa = [
    ...lods.flatMap((a) => runQa(a).map((f) => `LOD${a.lod} ${f.gate}: ${f.message}`)),
    ...runLodQa(lods).map((f) => `${f.gate}: ${f.message}`),
  ];
  const text: [string, string][] = [
    [
      'refs.md',
      refsMarkdown(asset.name, links, hasDossier ? relative(process.cwd(), dossier) : undefined),
    ],
    [
      'rubric.md',
      rubricMarkdown({
        asset: asset.name,
        renders,
        refs: links,
        triangles: lods.map(tris),
        qa,
        drift,
        metrics,
      }),
    ],
    ['critique.template.json', critiqueTemplate(asset.name, renders, metrics)],
  ];
  const files: string[] = [];
  for (const [name, bytes] of [...images, ...text]) {
    const path = join(dir, name);
    await writeWhole(path, bytes);
    files.push(path);
  }
  const cal = await calibrated(lod0, dirname(resolve(recipe)), dir);
  files.push(cal.file);
  if (!args.json) console.log(cal.line);
  const warnings = drift.map((f) => ({
    code: 'critique-drift',
    message: `${f} differs from the committed out/${asset.name}/${f}`,
    fix: `bun run shots ${relative('recipes', dirname(resolve(recipe)))} first, then critique what ships`,
  }));
  if (cal.inflated) warnings.push(cal.inflated);
  return { name: asset.name, files, warnings };
}
