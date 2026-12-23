// Prove the recipe folders: every recipe compiles at three LODs, passes QA, builds byte-identically
// twice and passes its own tests (`gate`), and its committed renders equal fresh ones (`renders`).
// "The gallery is green." A folder whose code and files have not changed since it last passed is
// not run again (scripts/lib/unit-key.ts).
//   bun run recipes               every folder's gate            (the gate step `recipes`)
//   bun run recipes t34 wolf      only these folders' gates
//   bun run renders [t34 …]       committed renders, checked     (the gate step `renders`)
//   bun run scripts/units.ts gate:t34 renders:wolf               any mix: what a CI job runs
//   … --fresh                     run them even if nothing changed · --json for agents

import { formatCount } from '../src/core/index.ts';
import { command } from './lib/command.ts';
import { report } from './lib/files.ts';
import { gateFolder } from './lib/recipe-gate.ts';
import { type Proof, prove, RESULT_MARK } from './lib/unit-run.ts';
import { allUnits, pickUnits, type Unit } from './lib/units.ts';

/** `--child <unit as JSON>`: gate that folder in this process and print its result. */
async function childMain(unit: Unit): Promise<number> {
  console.log(RESULT_MARK + JSON.stringify(await gateFolder(unit.dir, unit.file, unit.tests)));
  return 0;
}

/** Folders whose notes are printed in full; a longer run gets the count and how to read them. */
const NOTED = 3;

/**
 * What does not fail a folder: criteria its critique scored low, a critique older than its renders.
 * In the gate only the folders that ran have something new to say.
 */
export function notes(proofs: readonly Pick<Proof, 'result' | 'reused'>[]): string[] {
  const asked = proofs.length <= NOTED ? proofs : proofs.filter((p) => !p.reused);
  const noted = asked.filter((p) => p.result.warnings.length > 0);
  if (noted.length === 0) return [];
  const all = noted.flatMap((p) => p.result.warnings);
  if (asked.length > NOTED)
    return [
      `! ${all.length} critique notes on ${noted.length} folders; to read one's: bun run recipes <name>`,
    ];
  return [
    `! ${all.length} critique notes (what would raise the asset; none fails the gate)`,
    ...all.map((w) => `  ${w.file}  ${w.message}\n    fix: ${w.fix}`),
  ];
}

async function main(argv: readonly string[]): Promise<number> {
  const child = argv.indexOf('--child');
  if (child !== -1) return childMain(JSON.parse(argv[child + 1] ?? '') as Unit);
  const all = await allUnits();
  const json = argv.includes('--json');
  if (argv.includes('--fresh')) process.env['T3D_FRESH'] = '1';
  let units: Unit[];
  try {
    units = pickUnits(
      all,
      argv.filter((a) => !a.startsWith('--')),
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (json) console.log(JSON.stringify({ ok: false, error }));
    else console.error(`✗ recipes: ${error}`);
    return 2;
  }
  const proofs = await prove(units, {
    onPlan: (reused, run) =>
      console.error(`recipes: ${reused} unchanged since they last passed, ${run} to run`),
    onDone: (p) => {
      const bad = p.result.violations.length > 0;
      console.error(`${bad ? '✗' : '✔'} ${p.unit.id} ${p.seconds.toFixed(1)}s`);
    },
  });
  if (!json) for (const line of notes(proofs)) console.error(line);
  if (!json)
    for (const { asset, triangles } of proofs
      .filter((p) => !p.reused)
      .flatMap((p) => p.result.rows))
      console.log(`  ${asset.padEnd(20)} tris ${triangles.map(formatCount).join('/')}`);
  const reused = proofs.filter((p) => p.reused).length;
  const name = `${proofs.length} recipe units (${reused} unchanged, ${proofs.length - reused} run)`;
  return report(
    name,
    proofs.flatMap((p) => p.result.violations),
    json,
  );
}

if (import.meta.main) {
  await command(import.meta, ['--child', '--fresh', '--json']);
  process.exitCode = await main(process.argv.slice(2));
}
