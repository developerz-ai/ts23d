// One recipe folder's gate: its neural cache, its dossier, a compile at LOD 0/1/2 with QA and a
// byte-determinism check, the committed outputs and the critique. Pure of process state, so
// scripts/recipes.ts runs it in-process for one folder and in a child process per folder for many
// (a recipe's meshes and renders are only freed when its process ends).

import { loadAssets } from '../../src/cli/load.ts';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { type CompiledAsset, compile, type Lod } from '../../src/core/index.ts';
import { toGlb } from '../../src/export/index.ts';
import { runLodQa, runQa } from '../../src/qa/index.ts';
import { calibratedCheck, critiqueViolations, type readBaseline } from './critique.ts';
import type { Violation } from './files.ts';
import { neuralCacheViolations } from './neural-cache.ts';
import { neuralLicenceViolations } from './neural-licence.ts';

export interface FolderResult {
  readonly violations: Violation[];
  readonly critiques: Violation[];
  readonly calWarn: Violation[];
  readonly rows: { asset: string; triangles: number[] }[];
}

/** The committed out/<asset>/ must exist and describe what the recipe compiles to today. */
export async function staleOutputs(
  dir: string,
  file: string,
  name: string,
  triangles: readonly number[],
): Promise<Violation[]> {
  const fix = `bun run shots ${dir.slice(dir.lastIndexOf('/') + 1)}  (then commit ${dir}/out/)`;
  const out = `${dir}/out/${name}`;
  const missing: string[] = [];
  for (const f of ['manifest.json', 'hero.png', 'sheet.png'])
    if (!(await Bun.file(`${out}/${f}`).exists())) missing.push(f);
  if (missing.length > 0)
    return [
      { file, line: 1, message: `${name}: no committed ${missing.join(' + ')} in ${out}/`, fix },
    ];
  // `triangles` is what the GLB holds; a manifest whose compiled count differs (the exporter
  // dropped degenerate triangles) says so in `trianglesCompiled`, and the recipe compiles to that.
  const manifest = (await Bun.file(`${out}/manifest.json`).json()) as {
    triangles?: number[];
    trianglesCompiled?: number[];
  };
  const committed = manifest.trianglesCompiled ?? manifest.triangles ?? [];
  return committed.join('/') === triangles.join('/')
    ? []
    : [
        {
          file,
          line: 1,
          message: `${name}: committed outputs are stale (tris ${committed.join('/')} vs ${triangles.join('/')} now)`,
          fix,
        },
      ];
}

/** Gate one recipe folder. */
export async function gateFolder(
  dir: string,
  file: string,
  baseline: Awaited<ReturnType<typeof readBaseline>>,
): Promise<FolderResult> {
  const violations: Violation[] = [];
  const critiques: Violation[] = [];
  const calWarn: Violation[] = [];
  const rows: FolderResult['rows'] = [];
  violations.push(...(await neuralLicenceViolations(dir)));
  // A broken cache would throw from the loader below: report it and skip this recipe's build.
  const cacheViolations = await neuralCacheViolations(dir);
  violations.push(...cacheViolations);
  if (cacheViolations.length > 0) return { violations, critiques, calWarn, rows };
  if (!(await Bun.file(`${dir}/README.md`).exists()))
    violations.push({
      file,
      line: 1,
      message: `${dir} has no README.md dossier`,
      fix: `write ${dir}/README.md from the template in recipes/README.md (specs + sources first)`,
    });
  const loaded = await loadAssets(file);
  // The committed neural cache (ADR 014), offline, as `t3d build` sees it: hybrids build their
  // cached variant here too, so the committed out/ and this gate agree.
  await provideRecipeNeural(
    file,
    loaded.map((a) => a.name),
    false,
  );
  for (const asset of loaded) {
    const triangles: number[] = [];
    const lods: CompiledAsset[] = [];
    for (const lod of [0, 1, 2] as Lod[]) {
      const a = compile(asset, { lod });
      lods.push(a);
      triangles.push(a.parts.reduce((s, p) => s + (p.mesh ? p.mesh.indices.length / 3 : 0), 0));
      for (const f of runQa(a))
        violations.push({
          file,
          line: 1,
          message: `${asset.name} LOD${lod} ${f.gate}${f.part ? ` [${f.part}]` : ''}: ${f.message}`,
          fix: f.fix,
        });
      if (Bun.hash(toGlb(a)) !== Bun.hash(toGlb(compile(asset, { lod })))) {
        violations.push({
          file,
          line: 1,
          message: `${asset.name} LOD${lod} is not byte-deterministic`,
          fix: 'remove ambient state from build(): read ctx.rng/ctx.seed only',
        });
      }
    }
    // Cross-LOD gates: triangles fall LOD0 → LOD2 (DEFAULT_LOD_GATES).
    for (const f of runLodQa(lods))
      violations.push({
        file,
        line: 1,
        message: `${asset.name} ${f.gate}${f.part ? ` [${f.part}]` : ''}: ${f.message}`,
        fix: f.fix,
      });
    violations.push(...(await staleOutputs(dir, file, asset.name, triangles)));
    critiques.push(...(await critiqueViolations(dir, file, asset.name)));
    const cal = await calibratedCheck(dir, file, lods[0] ?? compile(asset), baseline);
    violations.push(...cal.enforced);
    calWarn.push(...cal.warned);
    rows.push({ asset: asset.name, triangles });
  }
  return { violations, critiques, calWarn, rows };
}
