// Importing a recipe names its assets; it must not sculpt them. `t3d list`, the gallery and every
// test that touches one recipe import them all, and four heads once derived their creases from the
// finished sculpt at module level: 12-19 s each, a minute of CPU to print a list of names. Work
// that needs the geometry belongs in `build`, or behind `lazyList` for creases and clips.

import { expect, it } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RECIPES = resolve(import.meta.dir, '..');
/** CPU an entry may cost, ms: a few times the dearest one (material graphs probed as they are
 *  defined), under load, and a tenth of what the heads cost. */
const BUDGET = 2000;

/** CPU ms each file adds when imported in this order, in one fresh process. */
async function importCost(files: readonly string[]): Promise<Record<string, number>> {
  const code = `
    await import(${JSON.stringify(resolve(RECIPES, '../src/index.ts'))});
    const cost = {};
    for (const file of ${JSON.stringify(files)}) {
      const before = process.cpuUsage();
      await import(file);
      const used = process.cpuUsage(before);
      cost[file] = (used.user + used.system) / 1000;
    }
    console.log(JSON.stringify(cost));`;
  const p = Bun.spawn([process.execPath, '-e', code], { stdout: 'pipe', stderr: 'inherit' });
  const out = await new Response(p.stdout).text();
  expect(await p.exited).toBe(0);
  return JSON.parse(out.trim().split('\n').at(-1) ?? '{}');
}

it('no recipe entry does geometry work when it is imported', async () => {
  const files = readdirSync(RECIPES)
    .map((name) => join(RECIPES, name, `${name}.ts`))
    .filter((file) => existsSync(file));
  expect(files.length).toBeGreaterThan(40);
  let slow = Object.entries(await importCost(files)).filter(([, ms]) => ms > BUDGET);
  // A busy machine can stretch one import: only an entry slow alone, twice over, is slow.
  for (let again = 0; again < 2 && slow.length > 0; again++)
    slow = (await Promise.all(slow.map(async ([file]) => Object.entries(await importCost([file])))))
      .flat()
      .filter(([, ms]) => ms > BUDGET);
  expect(slow.map(([file, ms]) => `${file}: ${Math.round(ms)} ms`)).toEqual([]);
}, 300_000);
