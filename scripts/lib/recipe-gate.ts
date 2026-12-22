// The `gate` unit of one recipe folder: its neural cache, its dossier, a compile at LOD 0/1/2 with QA
// and a byte-determinism check, the committed outputs, the critique, then the folder's own tests.
// Runs in a child process per folder (scripts/lib/unit-run.ts): a recipe's meshes and renders are
// only freed when its process ends.

import { loadAssets } from '../../src/cli/load.ts';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { type CompiledAsset, compile, type Lod } from '../../src/core/index.ts';
import { toGlb } from '../../src/export/index.ts';
import { runLodQa, runQa } from '../../src/qa/index.ts';
import { calibratedCheck, critiqueViolations, readBaseline } from './critique.ts';
import type { Violation } from './files.ts';
import { neuralCacheViolations } from './neural-cache.ts';
import { neuralLicenceViolations } from './neural-licence.ts';
import type { UnitResult } from './units.ts';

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

/** Run the given test files (never `bun test` with no paths: that runs every test). */
export function runTests(files: readonly string[]): Violation[] {
  if (files.length === 0) return [];
  const paths = files.map((f) => `./${f}`);
  const p = Bun.spawnSync(['bun', 'test', '--only-failures', '--timeout', '120000', ...paths], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });
  if (p.exitCode === 0) return [];
  const output = `${p.stdout}${p.stderr}`;
  // bun prints `path/x.test.ts:` above that file's failures.
  const red = files.find((f) => output.includes(`${f}:\n`) || output.includes(`${f}:\r\n`));
  return [
    {
      file: red ?? files[0]?.slice(0, files[0].lastIndexOf('/')) ?? '',
      line: 1,
      message: `recipe tests failed (exit ${p.exitCode}):\n${output.slice(-3000)}`,
      fix: `bun test ${paths.join(' ')}  and fix the failing recipe or test`,
    },
  ];
}

/** Gate one recipe folder. */
export async function gateFolder(
  dir: string,
  file: string,
  tests: readonly string[],
): Promise<UnitResult> {
  const violations: Violation[] = [];
  const warnings: Violation[] = [];
  const rows: { asset: string; triangles: number[] }[] = [];
  const baseline = await readBaseline();
  violations.push(...(await neuralLicenceViolations(dir)));
  // A broken cache would throw from the loader below: report it and skip this recipe's build.
  const cacheViolations = await neuralCacheViolations(dir);
  violations.push(...cacheViolations);
  if (cacheViolations.length > 0) return { violations, warnings, rows };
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
    const critique = await critiqueViolations(dir, file, asset.name);
    violations.push(...critique.enforced);
    warnings.push(...critique.warned);
    const cal = await calibratedCheck(dir, file, lods[0] ?? compile(asset), baseline);
    violations.push(...cal.enforced);
    warnings.push(...cal.warned);
    rows.push({ asset: asset.name, triangles });
  }
  violations.push(...runTests(tests));
  return { violations, warnings, rows };
}
