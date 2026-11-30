// Gate: every recipe compiles at LOD 0/1/2, passes QA, and is byte-deterministic (two builds,
// one hash); every asset lives in recipes/<name>/<name>.ts with a README.md dossier, and its
// committed out/<asset>/ (hero.png, sheet.png, manifest.json) matches a fresh compile, and carries
// a fresh critique.json scored ≥ CRITIQUE_MIN_SCORE (warn-only until ENFORCE_FROM). Then the
// shard's recipe tests (recipes/<name>/**/*.test.ts, plus its balanced share of the shared
// recipes/_*/ tests) run. "The gallery is green".
//   bun run recipes               every folder (T3D_SHARD=k/n: this shard's, scripts/lib/shard.ts)
//   bun run recipes t34 wolf      only these folders and their own tests (no shared tests)

import { formatCount } from '../src/core/index.ts';
import { workers } from './lib/budget.ts';
import { critiqueMode, readBaseline, warnCritiques } from './lib/critique.ts';
import { recipeFolders, report, tsFiles, type Violation } from './lib/files.ts';
import { pool } from './lib/pool.ts';
import { type FolderResult, gateFolder } from './lib/recipe-gate.ts';
import { crossRecipeImports } from './lib/recipe-imports.ts';
import { CURRENT_SHARD, recipeShard } from './lib/shard.ts';

export { staleOutputs } from './lib/recipe-gate.ts';

/** What one folder's child process costs at most (measured peak RSS, with headroom). */
export const FOLDER_BYTES = 1.5 * 2 ** 30;

/** The line a `--gate-one` child prints: its FolderResult as JSON. */
const RESULT_MARK = 'T3D_FOLDER_RESULT ';

/** One folder in its own process: its meshes and renders are freed when it exits. */
async function gateInChild(dir: string): Promise<FolderResult> {
  const p = Bun.spawn(['bun', 'run', 'scripts/recipes.ts', '--gate-one', dir], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  const line = out.split('\n').find((l) => l.startsWith(RESULT_MARK));
  if (code === 0 && line) return JSON.parse(line.slice(RESULT_MARK.length)) as FolderResult;
  const file = `${dir}/${dir.slice(dir.lastIndexOf('/') + 1)}.ts`;
  return {
    violations: [
      {
        file,
        line: 1,
        message: `the gate process for ${dir} died (exit ${code}):\n${`${err}${out}`.slice(-1500)}`,
        fix: `bun run scripts/recipes.ts ${dir.slice(dir.lastIndexOf('/') + 1)}  and fix the recipe (exit 137 is the OOM killer: the folder outgrew FOLDER_BYTES)`,
      },
    ],
    critiques: [],
    calWarn: [],
    rows: [],
  };
}

/** Gate the folders: one in-process, several as children, as many at once as cores and RAM allow. */
async function gateFolders(
  mine: readonly { dir: string; file: string }[],
  baseline: Awaited<ReturnType<typeof readBaseline>>,
): Promise<FolderResult[]> {
  const only = mine[0];
  if (mine.length === 1 && only) return [await gateFolder(only.dir, only.file, baseline)];
  const plan = workers(FOLDER_BYTES);
  console.error(
    `recipes: ${mine.length} folders, ${plan.n} at a time, ${plan.mode} (${plan.cpus} cores; ${(plan.bytes / 2 ** 30).toFixed(1)} GiB budget at ${(FOLDER_BYTES / 2 ** 30).toFixed(1)} GiB each)`,
  );
  return pool(mine, plan.n, (f) => gateInChild(f.dir));
}

/** The test files of the shared `recipes/_<name>` folders (never generated outputs under out/). */
export function sharedRecipeTests(tests: readonly string[]): string[] {
  return tests.filter((t) => {
    const [, dir, sub] = t.split('/');
    return t.endsWith('.test.ts') && sub !== 'out' && !!dir?.startsWith('_');
  });
}

/**
 * The recipe tests a shard runs: those inside its asset folders, plus the shared tests it owns
 * (`recipeShard` balances them across shards). Never generated outputs under out/.
 */
export function recipeTests(
  tests: readonly string[],
  dirs: readonly string[],
  shared: readonly string[],
): string[] {
  return tests.filter((t) => {
    const [, dir, sub] = t.split('/');
    if (!t.endsWith('.test.ts') || sub === 'out' || !dir) return false;
    return dir.startsWith('_') ? shared.includes(t) : dirs.includes(`recipes/${dir}`);
  });
}

/** Run the given test files (never `bun test` with no paths: that runs every test). */
function runTests(files: readonly string[], json: boolean): Violation[] {
  if (files.length === 0) return [];
  const p = Bun.spawnSync(['bun', 'test', '--timeout', '120000', ...files.map((f) => `./${f}`)], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });
  const output = `${p.stdout}${p.stderr}`;
  if (!json) console.error(output);
  return p.exitCode === 0
    ? []
    : [
        {
          file: files.length === 1 ? (files[0] ?? '') : 'recipes',
          line: 1,
          message: `recipe tests failed (exit ${p.exitCode}):\n${output.slice(-3000)}`,
          fix: `bun test ${files.map((f) => `./${f}`).join(' ')}  and fix the failing recipe or test`,
        },
      ];
}

/** `--gate-one <dir>`: gate that folder alone and print its result (the child of gateInChild). */
async function gateOne(dir: string): Promise<void> {
  const { folders } = await recipeFolders();
  const f = folders.find((x) => x.dir === dir);
  if (!f) throw new Error(`no recipe folder ${dir}. fix: name a folder as \`ls recipes\` lists it`);
  console.log(RESULT_MARK + JSON.stringify(await gateFolder(f.dir, f.file, await readBaseline())));
}

async function main(): Promise<void> {
  const one = process.argv.indexOf('--gate-one');
  if (one !== -1) return gateOne(process.argv[one + 1] ?? '');
  const json = process.argv.includes('--json');
  const violations: Violation[] = [];
  const critiques: Violation[] = [];
  const baseline = await readBaseline();
  const calWarn: Violation[] = [];
  const rows: { asset: string; triangles: number[] }[] = [];
  const { folders, stray } = await recipeFolders();
  for (const file of stray)
    violations.push({
      file,
      line: 1,
      message:
        "not an asset folder: recipes hold recipes/<name>/<name>.ts plus that folder's modules",
      fix: `move it to recipes/<name>/<name>.ts, or into recipes/_lib/ if it is a shared helper`,
    });
  const all = await tsFiles('recipes');
  for (const f of all) violations.push(...crossRecipeImports(f, await Bun.file(f).text()));
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const shard = recipeShard(folders, sharedRecipeTests(all), CURRENT_SHARD);
  const mine = only.length
    ? shard.gate.filter((f) => only.some((o) => f.dir === `recipes/${o}`))
    : shard.gate;
  for (const o of only.filter((o) => !folders.some((f) => f.dir === `recipes/${o}`)))
    violations.push({
      file: `recipes/${o}`,
      line: 1,
      message: `no recipe folder recipes/${o}/${o}.ts`,
      fix: 'name folders as `ls recipes` lists them: bun run recipes t34 wolf',
    });
  const results = await gateFolders(mine, baseline);
  for (const r of results) {
    violations.push(...r.violations);
    critiques.push(...r.critiques);
    calWarn.push(...r.calWarn);
    rows.push(...r.rows);
  }
  const tests = recipeTests(
    all,
    mine.map((f) => f.dir),
    only.length ? [] : shard.sharedTests,
  );
  violations.push(...runTests(tests, json));
  if (critiqueMode() === 'enforce') violations.push(...critiques);
  else warnCritiques(critiques);
  warnCritiques(calWarn);
  if (!json)
    for (const r of rows)
      console.log(`  ${r.asset.padEnd(20)} tris ${r.triangles.map(formatCount).join('/')}`);
  process.exitCode = report(
    `recipes (${rows.length} assets, ${tests.length} test files)`,
    violations,
    json,
  );
}

if (import.meta.main) await main();
