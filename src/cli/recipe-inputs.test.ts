// Which saves make a helper's result one about another revision of the recipe.

import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { changedSince } from './recipe-inputs.ts';

const dir = mkdtempSync(join(tmpdir(), 't3d-inputs-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const put = (rel: string, text = ''): string => {
  const p = join(dir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  return p;
};
const wolf = put('assets/wolf/wolf.ts', "import { l } from './legs.ts';\nexport const w = l;\n");
put('assets/wolf/legs.ts', "import { r } from '../_lib/rivets.ts';\nexport const l = r;\n");
put('assets/_lib/rivets.ts', 'export const r = 1;\n');
put('assets/crate/crate.ts', 'export const c = 1;\n');

/** Save `rel`, and ask about everything since just before. */
async function saved(rel: string): Promise<boolean> {
  await Bun.sleep(60);
  const since = Date.now() - 20;
  put(rel, 'export const r = 2;\n');
  return changedSince(wolf, since);
}

it('sees a save of anything the recipe is made from', async () => {
  for (const rel of [
    'assets/_lib/rivets.ts',
    'assets/wolf/tune.json',
    'assets/wolf/neural/abc/record.json',
    'assets/wolf/legs.ts',
  ])
    expect([rel, await saved(rel)]).toEqual([rel, true]);
});

it('sees a file put back with an old time: a checkout or a move', async () => {
  await Bun.sleep(60);
  const since = Date.now() - 20;
  utimesSync(put('assets/wolf/legs.ts'), 1, 1);
  expect(changedSince(wolf, since)).toBe(true);
});

it('sees an input that was removed: no file is left to look at', async () => {
  for (const gone of ['neural/abc/record.json', 'neural/abc', 'tune.json']) {
    put('assets/wolf/neural/abc/record.json');
    put('assets/wolf/tune.json');
    await Bun.sleep(60);
    const since = Date.now() - 20;
    expect([gone, changedSince(wolf, since)]).toEqual([gone, false]);
    rmSync(join(dir, 'assets/wolf', gone), { recursive: true });
    expect([gone, changedSince(wolf, since)]).toEqual([gone, true]);
  }
});

it('does not mind another recipe, or what the build writes under the folder', async () => {
  expect(await saved('assets/crate/crate.ts')).toBe(false);
  // The first build makes its --out beside the recipe: that moves the folder's own time.
  const since = Date.now() - 20;
  put('assets/wolf/out/wolf/sheet.png');
  expect(changedSince(wolf, since, [join(dir, 'assets/wolf')])).toBe(false);
  expect(changedSince(wolf, since)).toBe(true);
  expect(await saved('assets/wolf/out/wolf/lod0.glb')).toBe(false);
});
