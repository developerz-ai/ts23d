// Compile worker: recipe → CompiledAsset → GLB bytes, off the main thread. The library has zero
// dependencies, so it runs here unchanged; large buffers are transferred back, not copied. It also
// answers the catalog, per-asset manifests and the painted trim sheet. Several of these run in a
// pool (`worker-pool.ts`); each imports only the recipe modules its jobs name.

import {
  type Asset,
  type CompiledAsset,
  compile,
  DEFAULT_SHEET,
  type Lod,
  manifestOf,
  massProperties,
  materialsOf,
  raisedSheet,
  sheetFor,
  sheetWith,
  triangleCount,
} from '@developerz.ai/ts23d';
import { regionsSampled } from '@developerz.ai/ts23d/material';
import type {
  Answer,
  BuildRequest,
  BuildResult,
  Manifest,
  Sheet,
  Target,
  WorkerIn,
  WorkerOut,
} from './compile-protocol.ts';
import { dioramaFor } from './diorama.ts';
import { glbOf, nodeParts } from './glb-export.ts';
import { fetchFor, setTier } from './neural-load.ts';
import { type Discovered, discover, importFile } from './recipe-modules.ts';
import { defineOwn, rowsOf } from './sheet-rows.ts';

const recipes = new Map<string, Asset>();
/** Compiles kept for the next ask about the same asset (its sheet, its manifest), oldest first. */
const compiled = new Map<string, CompiledAsset>();
const KEEP = 4;

const register = (list: readonly Discovered[]): void => {
  for (const d of list) recipes.set(d.asset.name, d.recipe);
};

/** The asset `name`, exported by the entry module `file` (only that module is imported). */
async function recipeNamed(name: string, file: string): Promise<Asset> {
  if (!recipes.has(name)) register(await importFile(file));
  const asset = recipes.get(name);
  if (!asset) throw new Error(`recipes/${file} exports no asset named '${name}'`);
  return asset;
}

async function resolve(t: Target): Promise<Asset> {
  if (t.kind === 'diorama') return dioramaFor(t.name, t.footprint);
  if (t.neural) await fetchFor(t.name, t.neural);
  return recipeNamed(t.name, t.file);
}

/** Compile once per asset and LOD (and tier); GLB variants and the manifest reuse it. */
function compiled0(asset: Asset, lod: Lod, models = false): CompiledAsset {
  const key = `${asset.name}@${lod}${models ? '+models' : ''}`;
  const hit = compiled.get(key);
  if (hit) return hit;
  // One recipe may hold both tiers: with its model outputs, or (CPU tier) with every ask a miss.
  setTier(asset.name, models);
  // Declared creases are for QA, which does not run here, and a sculpted head derives its own from the
  // whole LOD0 skull: half of its time on the page.
  const c = compile({ ...asset, creases: [] }, { lod });
  // Diorama bases are one-offs; only recipes are worth keeping, and only the last few: a visitor
  // browses many assets, and a heavy one is tens of megabytes of geometry.
  if (recipes.get(asset.name) === asset) compiled.set(key, c);
  for (const old of compiled.keys()) if (compiled.size > KEEP) compiled.delete(old);
  return c;
}

async function build(request: BuildRequest): Promise<BuildResult> {
  const asset = await resolve(request.target);
  const t0 = performance.now();
  const t = request.target;
  const models = t.kind === 'recipe' && Boolean(t.neural);
  const c = compiled0(asset, request.lod, models);
  const chain = () => ([0, 1, 2] as const).map((lod) => compiled0(asset, lod, models));
  const glb = glbOf(c, request, chain);
  // The parts list names the GLB's nodes, not the compile parts (static ones merge into pivots).
  const parts = nodeParts(
    glb,
    c.parts.map((p) => ({
      name: p.name,
      motion: p.motion?.kind ?? null,
      emitter: p.emitter?.kind ?? null,
    })),
  );
  const triangles = c.parts.reduce((n, p) => n + (p.mesh ? triangleCount(p.mesh) : 0), 0);
  const mp = c.physics ? massProperties(c) : null;
  return {
    glb,
    triangles,
    budget: asset.budget.triangles[request.lod],
    ms: performance.now() - t0,
    parts,
    materials: materialsOf(c),
    regions: regionsSampled(c),
    ...(c.medium ? { medium: c.medium } : {}),
    ...(mp ? { mass: { kg: mp.mass, centre: [...mp.centerOfMass] } } : {}),
  };
}

async function manifest(name: string, file: string): Promise<Manifest> {
  const asset = await recipeNamed(name, file);
  const lods = ([0, 1, 2] as const).map((lod) => compiled0(asset, lod));
  const {
    qa: _qa,
    files: _files,
    ...rest
  } = manifestOf(asset, lods, { lods: [] }, [], undefined, {
    animations: true, // the gallery builds its GLBs with clips
  });
  return rest;
}

type SheetAsk = Extract<WorkerIn, { readonly sheet: true }>;

/**
 * The sheet of one asset (its own project materials on the custom rows), or the built-ins alone.
 * The library keeps the built-in rows per size and paints only the asset's own; UVs are sheet
 * fractions, so any power-of-two size maps the same strips.
 */
async function painted({ size, of, materials, regions }: SheetAsk): Promise<Sheet> {
  // The house sheet is 4096² (~18 s); the browser paints 2048² unless a tier asks otherwise.
  const recipe = { ...DEFAULT_SHEET, size: size ?? 2048 };
  if (!of) {
    const { albedo, normal, orm } = raisedSheet(sheetWith([], recipe)); // copies: the kept one survives the transfer
    return { size: recipe.size, albedo: albedo.slice(), normal: normal.slice(), orm: orm.slice() };
  }
  const t = of.target;
  if (materials && regions && t.kind === 'recipe') {
    await recipeNamed(t.name, t.file); // its module defines them
    defineOwn(materials);
    try {
      return rowsOf(sheetWith(materials, recipe), regions);
    } catch (error) {
      console.warn(`ts23d: compiling ${t.name} for a material that only its build defines`, error);
    }
  }
  const asset = await resolve(t);
  const c = compiled0(asset, of.lod, t.kind === 'recipe' && Boolean(t.neural));
  return rowsOf(sheetFor(c, recipe), regionsSampled(c));
}

const post = (msg: WorkerOut, transfer: Transferable[] = []): void =>
  (self as unknown as { postMessage(m: WorkerOut, t: Transferable[]): void }).postMessage(
    msg,
    transfer,
  );

self.addEventListener('message', async (e: MessageEvent<WorkerIn>) => {
  const { id } = e.data;
  try {
    let answer: Answer;
    let transfer: Transferable[] = [];
    if ('list' in e.data) {
      const found = await discover(e.data.list);
      register(found);
      answer = found.map(({ asset, file, family }) => ({ asset, file, family }));
    } else if ('manifest' in e.data) answer = await manifest(e.data.manifest, e.data.file);
    else if ('sheet' in e.data) {
      const s = await painted(e.data);
      answer = s;
      transfer = [s.albedo.buffer, s.normal.buffer, s.orm.buffer];
    } else {
      const result = await build(e.data.request);
      answer = result;
      transfer = [result.glb.buffer];
    }
    post({ id, ok: true, answer }, transfer);
  } catch (error) {
    console.error('ts23d: the compile worker failed', error); // the page gets no stack
    post({ id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});
