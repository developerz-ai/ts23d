// Importing a recipe names its assets; it must not sculpt them. `t3d list`, the gallery and every
// test that touches one recipe import them all, and four heads once derived their creases from the
// finished sculpt at module level: 12-19 s each, a minute of CPU to print a list of names. Work
// that needs the geometry belongs in `build`, or behind `lazyList` for creases and clips.
//
// An entry's cost is that of a cold process importing it alone: in one process a module two recipes
// share is charged to the first, and the second passes whatever it costs on its own, or even though it
// needs something that the first one set up.

import { afterAll, beforeAll, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const RECIPES = resolve(import.meta.dir, '..');
/** CPU an entry may cost over the library's own import, ms: a few times the dearest one (material
 *  graphs probed as they are defined), under load, and a tenth of what the heads cost. */
const BUDGET = 2000;
/** Wall time an import may take before its process is ended, ms: one that never settles would run on
 *  after the test. */
const DEADLINE = 30_000;
/** Processes at a time: the cores of a CI runner. */
const AT_ONCE = 4;

/** CPU ms a fresh process spends importing `file`, the library already loaded; Infinity when the
 *  import fails, ends the process itself or is still running at the deadline. */
async function importCost(file: string, deadline = DEADLINE): Promise<number> {
  // The recipe may print too, or end the process: only a line with this tag is the measurement.
  const tag = crypto.randomUUID();
  const code = `
    await import(${JSON.stringify(resolve(RECIPES, '../src/index.ts'))});
    const before = process.cpuUsage();
    await import(${JSON.stringify(file)});
    const used = process.cpuUsage(before);
    console.log('${tag} ' + (used.user + used.system) / 1000);
    process.exit(0);`;
  const p = Bun.spawn([process.execPath, '-e', code], {
    stdout: 'pipe',
    stderr: 'inherit',
    timeout: deadline,
    killSignal: 'SIGKILL',
  });
  const out = await new Response(p.stdout).text();
  const ms = new RegExp(`^${tag} ([\\d.]+)$`, 'm').exec(out)?.[1];
  return (await p.exited) === 0 && ms !== undefined ? Number(ms) : Number.POSITIVE_INFINITY;
}

/** The files over budget, with their cost; `AT_ONCE` processes measure at a time, one file each. */
async function slowOf(files: readonly string[], budget = BUDGET): Promise<[string, number][]> {
  const slow: [string, number][] = [];
  const queue = [...files];
  const work = async (): Promise<void> => {
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      const ms = await importCost(file);
      if (ms > budget) slow.push([file, ms]);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return slow;
}

let dir = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 't3d-import-cost-'));
  const write = (name: string, code: string): void => writeFileSync(join(dir, name), code);
  write('shared.mjs', 'const t = process.cpuUsage(); while (process.cpuUsage(t).user < 3e5);');
  write('one.mjs', "import './shared.mjs';");
  write('two.mjs', "import './shared.mjs';");
  write('quick.mjs', 'export {};');
  write('sets.mjs', 'globalThis.ready = true;');
  write('needs.mjs', "if (!globalThis.ready) throw new Error('nothing is ready');");
  write('spared.mjs', "if (!globalThis.ready) await import('./shared.mjs');");
  write('quits.mjs', 'process.exit(0);');
  write('hangs.mjs', 'setInterval(() => {}, 1000); await new Promise(() => {});');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('charges each entry the whole of a module it shares with another', async () => {
  for (const name of ['one.mjs', 'two.mjs']) {
    const ms = await importCost(join(dir, name));
    expect(ms).toBeGreaterThan(250);
    expect(ms).toBeLessThan(Number.POSITIVE_INFINITY);
  }
}, 300_000);

it('an import that ends the process itself is no quick one', async () => {
  expect(await importCost(join(dir, 'quits.mjs'))).toBe(Number.POSITIVE_INFINITY);
}, 300_000);

it('ends an import that never settles, and counts it as slow', async () => {
  const start = performance.now();
  expect(await importCost(join(dir, 'hangs.mjs'), 3000)).toBe(Number.POSITIVE_INFINITY);
  const took = performance.now() - start;
  expect(took).toBeGreaterThan(2900);
  expect(took).toBeLessThan(DEADLINE);
}, 300_000);

it('finds every slow entry, two that share the slow module and one that quits', async () => {
  const names = ['quick.mjs', 'one.mjs', 'quits.mjs', 'two.mjs'];
  const slow = await slowOf(
    names.map((name) => join(dir, name)),
    250,
  );
  expect(slow.map(([file]) => file).sort()).toEqual(
    ['one.mjs', 'quits.mjs', 'two.mjs'].map((name) => join(dir, name)),
  );
}, 300_000);

it('lets no entry live on what the one before it set up', async () => {
  // Failure first: in one process with `sets`, `needs` did not throw and `spared` had no work to do.
  const names = ['sets.mjs', 'needs.mjs', 'spared.mjs'];
  const slow = await slowOf(
    names.map((name) => join(dir, name)),
    250,
  );
  expect(slow.map(([file]) => file).sort()).toEqual(
    ['needs.mjs', 'spared.mjs'].map((name) => join(dir, name)),
  );
}, 300_000);

it('no recipe entry does geometry work when it is imported', async () => {
  const files = readdirSync(RECIPES)
    .map((name) => join(RECIPES, name, `${name}.ts`))
    .filter((file) => existsSync(file));
  expect(files.length).toBeGreaterThan(40);
  let slow = await slowOf(files);
  // A busy machine can stretch one import: only an entry slow three times over is slow.
  for (let again = 0; again < 2 && slow.length > 0; again++)
    slow = await slowOf(slow.map(([file]) => file));
  expect(slow.map(([file, ms]) => `${file}: ${Math.round(ms)} ms`)).toEqual([]);
}, 300_000);
