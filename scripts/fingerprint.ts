// Proof that a refactor changed no bytes, and how much faster it made things: every asset's GLB
// and QA verdict per LOD, hashed, with the seconds each stage took. The recipes gate proves one
// tree deterministic; this compares two trees.
//   bun run fingerprint --save            record this tree in .ts23d/fingerprint.json (do it first)
//   bun run fingerprint [t34 wolf]        compare: exit 1 naming every asset whose bytes moved
//   bun run fingerprint --json            the comparison, for agents
// One child process per folder (as in the recipes gate): a recipe registers materials globally, and
// its meshes are freed when the process ends. Seconds are only comparable on an equally busy machine.

import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { loadAssets } from '../src/cli/load.ts';
import { provideRecipeNeural } from '../src/cli/neural-store.ts';
import { type CompiledAsset, compile, type Lod } from '../src/core/index.ts';
import { toGlb } from '../src/export/index.ts';
import { runLodQa, runQa } from '../src/qa/index.ts';
import { workers } from './lib/budget.ts';
import { command } from './lib/command.ts';
import { recipeFolders } from './lib/files.ts';
import { comparePrints, exitCode, type Print, type Prints, printLines } from './lib/fingerprint.ts';
import { pool } from './lib/pool.ts';
import { UNIT_BYTES } from './lib/unit-run.ts';

export const SAVED = '.ts23d/fingerprint.json';
const MARK = 'T3D_PRINT ';

const hash = (bytes: Uint8Array | string): string => Bun.hash(bytes).toString(16);

/** Every `<folder>/<asset>/lod<n>` of one recipe file, and `…/lods` for the cross-LOD gates. */
async function printFile(file: string): Promise<Prints> {
  const assets = await loadAssets(file);
  await provideRecipeNeural(
    file,
    assets.map((a) => a.name),
    false,
  );
  const out: Record<string, Print> = {};
  const folder = file.split('/')[1] ?? '';
  for (const asset of assets) {
    const lods: CompiledAsset[] = [];
    for (const lod of [0, 1, 2] as Lod[]) {
      const t0 = performance.now();
      const made = compile(asset, { lod });
      lods.push(made);
      const t1 = performance.now();
      const glb = hash(toGlb(made));
      const t2 = performance.now();
      const qa = hash(JSON.stringify(runQa(made)));
      const t3 = performance.now();
      out[`${folder}/${asset.name}/lod${lod}`] = {
        glb,
        qa,
        ms: { compile: t1 - t0, glb: t2 - t1, qa: t3 - t2 },
      };
    }
    const t = performance.now();
    const qa = hash(JSON.stringify(runLodQa(lods)));
    const ms = { compile: 0, glb: 0, qa: performance.now() - t };
    out[`${folder}/${asset.name}/lods`] = { glb: '', qa, ms };
  }
  return out;
}

async function printInChild(file: string): Promise<Prints> {
  const p = Bun.spawn(['bun', 'run', 'scripts/fingerprint.ts', '--one', file], {
    stdout: 'pipe',
    stderr: 'inherit',
    env: process.env,
  });
  const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
  const line = out.split('\n').find((l) => l.startsWith(MARK));
  if (code !== 0 || !line)
    throw new Error(`${file} did not compile (exit ${code}). fix: bun run t3d build ${file}`);
  return JSON.parse(line.slice(MARK.length)) as Prints;
}

async function main(argv: readonly string[]): Promise<number> {
  const one = argv.indexOf('--one');
  if (one !== -1) {
    console.log(MARK + JSON.stringify(await printFile(argv[one + 1] ?? '')));
    return 0;
  }
  const only = argv.filter((a) => !a.startsWith('--'));
  const { folders } = await recipeFolders();
  const unknown = only.filter((o) => !folders.some((f) => f.dir === `recipes/${o}`));
  if (unknown.length > 0) {
    console.error(
      `✗ fingerprint: no recipe folder ${unknown.join(', ')}. fix: name folders as \`ls recipes\` lists them`,
    );
    return 2;
  }
  const mine = folders.filter((f) => only.length === 0 || only.includes(f.dir.slice(8)));
  const prints = await pool(mine, workers(UNIT_BYTES).n, (f) => printInChild(f.file));
  const now: Prints = Object.assign({}, ...prints);
  const file = Bun.file(SAVED);
  const before: Prints = (await file.exists()) ? await file.json() : {};
  if (argv.includes('--save')) {
    await mkdir(dirname(SAVED), { recursive: true });
    await Bun.write(SAVED, `${JSON.stringify({ ...before, ...now }, null, 1)}\n`);
    console.log(`✔ fingerprint: ${Object.keys(now).length} saved in ${SAVED}`);
    return 0;
  }
  if (Object.keys(before).length === 0) {
    console.error(
      `✗ fingerprint: nothing to compare with. fix: on the tree before your change, bun run fingerprint --save`,
    );
    return 2;
  }
  const diff = comparePrints(before, now, only.length === 0);
  if (argv.includes('--json')) console.log(JSON.stringify({ ok: exitCode(diff) === 0, ...diff }));
  else for (const l of printLines(diff)) console.log(l);
  return exitCode(diff);
}

if (import.meta.main) {
  await command(import.meta, ['--save', '--one', '--json']);
  process.exitCode = await main(process.argv.slice(2));
}
