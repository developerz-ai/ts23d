// The `gate` unit of one recipe folder: its neural cache, its dossier, a compile at LOD 0/1/2 with QA
// and a second one that must give the same bytes and materials whatever else the process holds
// (strangers.ts), far LODs in the colours of the near one, the committed outputs, the critique, then
// the folder's own tests.
// Runs in a child process per folder (scripts/lib/unit-run.ts): a recipe's meshes and renders are
// only freed when its process ends.

import { loadAssets } from '../../src/cli/load.ts';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import {
  type Asset,
  type CompiledAsset,
  compile,
  isTs23dError,
  type Lod,
} from '../../src/core/index.ts';
import { toGlb } from '../../src/export/index.ts';
import { materialsOf } from '../../src/material/index.ts';
import { customIds, customIndex } from '../../src/material/slots.ts';
import { clipOffsets, lodColourWarnings, runLodQa, runQa } from '../../src/qa/index.ts';
import { calibratedCheck, critiqueViolations, readBaseline } from './critique.ts';
import { farCost } from './far-cost.ts';
import { append, type Violation } from './files.ts';
import { neuralCacheViolations } from './neural-cache.ts';
import { neuralLicenceViolations } from './neural-licence.ts';
import { applyQaBaseline, type Seen } from './qa-ratchet.ts';
import { amongStrangers, lateMaterials, rowClashes } from './strangers.ts';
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

/** What is wrong with `a`, `asset` compiled alone: two materials of it on one row, or other bytes or
 *  materials when it is compiled again beside other recipes' materials. */
export function unsteady(asset: Asset, a: CompiledAsset, file: string): Violation[] {
  const seen = (c: CompiledAsset): { glb: number | bigint; ids: string } => ({
    glb: Bun.hash(toGlb(c)),
    ids: materialsOf(c).join(', '),
  });
  const alone = seen(a);
  const at = `${asset.name} LOD${a.lod}`;
  let again: ReturnType<typeof seen>;
  try {
    again = amongStrangers(() => seen(compile(asset, { lod: a.lod })));
  } catch (e) {
    // It builds alone, or there were no `a`: what stops it is what the other recipes hold.
    if (!isTs23dError(e)) throw e;
    const message = `${at} does not build beside other recipes: ${e.message}`;
    return [{ file, line: 1, message, fix: e.fix }];
  }
  const out: Violation[] = rowClashes(materialsOf(a), customIndex).map((clash) => ({
    file,
    line: 1,
    message: `${at}: ${clash}`,
    fix: 'give one of the two a row the asset leaves free: defineMaterial({ id, row: … })',
  }));
  if (again.ids !== alone.ids)
    out.push({
      file,
      line: 1,
      message: `${at} maps onto [${alone.ids}] alone and onto [${again.ids}] beside other recipes' materials`,
      fix: "say what hand-written UVs map onto: mappedOnto(mesh, '<material id>')",
    });
  if (again.glb !== alone.glb)
    out.push({
      file,
      line: 1,
      message: `${at} is not byte-deterministic`,
      fix: 'remove ambient state from build(): read ctx.rng/ctx.seed only',
    });
  return out;
}

/** What QA notices and cannot prove, as `t3d build` prints it: a warning, never a failure. */
const advice = (file: string, lods: readonly CompiledAsset[]): Violation[] =>
  clipOffsets(lods).map((f) => ({
    file,
    line: 1,
    message: `${lods[0]?.name} ${f.gate}${f.part ? ` [${f.part}]` : ''}: ${f.message}`,
    fix: f.fix,
  }));

/** What `t3d review` warns of, the gallery may not have: a far LOD in another colour than LOD0. */
export const farColours = (file: string, lods: readonly CompiledAsset[]): Violation[] =>
  lodColourWarnings(lods).map(({ message, fix }) => ({
    file,
    line: 1,
    message: `${lods[0]?.name}: ${message}`,
    fix: `${fix} (bun run t3d review ${file} draws it)`,
  }));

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
  append(violations, await neuralLicenceViolations(dir));
  // A broken cache would throw from the loader below: report it and skip this recipe's build.
  const cacheViolations = await neuralCacheViolations(dir);
  append(violations, cacheViolations);
  if (cacheViolations.length > 0) return { violations, warnings, rows };
  if (!(await Bun.file(`${dir}/README.md`).exists()))
    violations.push({
      file,
      line: 1,
      message: `${dir} has no README.md dossier`,
      fix: `write ${dir}/README.md from the template in recipes/README.md (specs + sources first)`,
    });
  const loaded = await loadAssets(file);
  const defined = customIds();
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
    const seen: Seen[] = [];
    const took: number[] = [];
    for (const lod of [0, 1, 2] as Lod[]) {
      const t0 = Bun.nanoseconds();
      const a = compile(asset, { lod });
      took.push((Bun.nanoseconds() - t0) / 1e6);
      lods.push(a);
      triangles.push(a.parts.reduce((s, p) => s + (p.mesh ? p.mesh.indices.length / 3 : 0), 0));
      append(
        seen,
        runQa(a).map((finding) => ({ at: `LOD${lod}`, finding })),
      );
      append(violations, unsteady(asset, a, file));
    }
    // Cross-LOD gates: triangles fall LOD0 → LOD2, far pieces still touch (DEFAULT_LOD_GATES).
    append(
      seen,
      runLodQa(lods).map((finding) => ({ at: '', finding })),
    );
    const qa = applyQaBaseline(file, asset.name, seen);
    append(violations, qa.enforced);
    append(warnings, qa.warned);
    append(warnings, advice(file, lods));
    append(warnings, farCost(file, asset.name, took));
    append(violations, farColours(file, lods));
    append(violations, await staleOutputs(dir, file, asset.name, triangles));
    const critique = await critiqueViolations(dir, file, asset.name);
    append(violations, critique.enforced);
    append(warnings, critique.warned);
    const cal = await calibratedCheck(dir, file, lods[0] ?? compile(asset), baseline);
    append(violations, cal.enforced);
    append(warnings, cal.warned);
    rows.push({ asset: asset.name, triangles });
  }
  for (const id of lateMaterials(defined, customIds()))
    violations.push({
      file,
      line: 1,
      message: `material '${id}' is defined while an asset builds, where nothing compares it with another recipe's of that id`,
      fix: 'define it at the top level of its module: const MOSS = defineMaterial({ … })',
    });
  append(violations, runTests(tests));
  return { violations, warnings, rows };
}
