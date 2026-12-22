// Refresh the committed outputs, recipes/<dir>/out/<asset>/{sheet.png, hero.png (path traced),
// blueprint.png, icon.png…, manifest.json}: what GitHub and the gallery show next to each recipe.
// The `renders` gate step fails when they no longer equal a fresh render. Also rewrites the preview
// block in the folder's README (scripts/recipe-readmes.ts).
//   bun run shots                 every folder whose committed renders are not proven current
//   bun run shots t34 tiger_1     these folders, unless proven current
//   bun run shots --force [t34]   render anyway
// Each folder renders into a sibling temp dir and replaces out/ only when every step succeeded: a
// failure (a half-edited shared module) keeps the old outputs. One `bun` process per folder
// (scripts/shots-folder.ts) runs all four renders from one import and one compile per asset and LOD.

import { rename, rm } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { workers } from './lib/budget.ts';
import { keepCritiques } from './lib/critique.ts';
import { packPool } from './lib/pool.ts';
import { tempOut } from './lib/unit-renders.ts';
import { UNIT_BYTES } from './lib/unit-run.ts';
import { readUnit, saveUnit } from './lib/unit-store.ts';
import { allUnits, pickUnits, type Unit, unitKeys } from './lib/units.ts';
import { writeReadme } from './recipe-readmes.ts';

/** Renders every output of `file` into `tmp`; resolves true when all of them succeeded. */
export type Runner = (file: string, tmp: string) => Promise<boolean>;

/** One hash over a folder's files and their paths. */
export async function digest(dir: string): Promise<string> {
  const h = new Bun.CryptoHasher('sha256');
  const files = await Array.fromAsync(new Bun.Glob('**/*').scan({ cwd: dir, dot: true }));
  for (const f of files.sort()) h.update(`\0${f}\0`).update(await Bun.file(join(dir, f)).bytes());
  return h.digest('hex');
}

/**
 * Render one folder's outputs atomically: temp dir → out/ on success, old out/ kept on failure.
 * Returns the digest of what it installed, undefined when the render failed.
 */
export async function refresh(dir: string, file: string, run: Runner): Promise<string | undefined> {
  const out = join(dir, 'out');
  const tmp = tempOut(dir);
  await rm(tmp, { recursive: true, force: true });
  if (!(await run(file, tmp))) {
    await rm(tmp, { recursive: true, force: true });
    return undefined;
  }
  // Committed critiques survive a refresh (the gate then judges whether they're stale).
  await keepCritiques(out, tmp);
  const installed = await digest(tmp);
  // Whole-folder swap (drops assets the recipe no longer exports); out/ is only deleted once the new
  // one is in place.
  const old = join(dir, `.out-old-${process.pid}`);
  await rename(out, old).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ENOENT') throw e; // ENOENT: the folder's first render
  });
  await rename(tmp, out);
  await rm(old, { recursive: true, force: true });
  return installed;
}

/** Render one folder and record the pass: what was just written is current, if its inputs held still. */
async function refreshUnit(u: Unit, inputs: string): Promise<boolean> {
  const t0 = Bun.nanoseconds();
  let cpu = 0;
  let rss = 0;
  let log = '';
  const installed = await refresh(u.dir, u.file, async (file, tmp) => {
    const p = Bun.spawn(['bun', 'run', 'scripts/shots-folder.ts', file, tmp], {
      stdout: 'pipe',
      stderr: 'pipe',
      env: process.env,
    });
    const [out, err, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    log = `${err}${out}`;
    cpu = Number(p.resourceUsage()?.cpuTime.total ?? 0) / 1e6;
    rss = p.resourceUsage()?.maxRSS ?? 0;
    return code === 0;
  });
  const s = ((Bun.nanoseconds() - t0) / 1e9).toFixed(1);
  if (installed === undefined) {
    console.error(
      `${log.slice(-3000)}\n✘ ${u.dir}: render failed after ${s}s, kept the previous out/`,
    );
    return false;
  }
  const now = await unitKeys()(u);
  // A new asset folder under out/ needs its row in the README's preview block, which moves the key.
  const readme = await writeReadme(u.dir);
  if (readme) console.log(`✔ ${u.dir}/README.md preview`);
  const { key } = readme ? await unitKeys()(u) : now;
  // Looked at last: whatever the key saw under out/ is what was installed.
  const still = now.inputs === inputs && (await digest(join(u.dir, 'out'))) === installed;
  const result = { violations: [], warnings: [], rows: [] };
  await saveUnit(u.id, { key: still ? key : '', cpu: Math.round(cpu * 10) / 10, rss, result });
  console.log(`✔ ${u.dir} ${s}s${still ? '' : ' (edited meanwhile: run shots again when done)'}`);
  return true;
}

async function main(argv: readonly string[]): Promise<number> {
  const names = argv.filter((a) => !a.startsWith('--'));
  const units = pickUnits(await allUnits(['renders']), names);
  const keyOf = unitKeys();
  const known = await Promise.all(
    units.map(async (u) => ({ u, last: await readUnit(u.id), ...(await keyOf(u)) })),
  );
  const todo = argv.includes('--force') ? known : known.filter((k) => k.last?.key !== k.key);
  if (todo.length < known.length)
    console.log(`${known.length - todo.length} already current (--force renders them anyway)`);
  const done = await packPool(
    todo.sort((a, b) => (b.last?.cpu ?? 0) - (a.last?.cpu ?? 0)),
    {
      slots: Math.max(1, Math.floor(availableParallelism() / 2)),
      bytes: workers(UNIT_BYTES).bytes,
      bytesOf: (k) => k.last?.rss ?? UNIT_BYTES,
    },
    ({ u, inputs }) => refreshUnit(u, inputs),
  );
  return done.every(Boolean) ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
