// Which changes make a helper's result one about another revision of the recipe.

import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inputsDiffer, inputsOf } from './recipe-inputs.ts';
import { FOLDER_LOCK, requestLock, requestNote } from './scratch.ts';
import { writeTogether } from './write-file.ts';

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
put('assets/wolf/tune.json', '{}');
put('assets/wolf/neural/abc/record.json');

/** Whether the inputs of wolf differ after `change`. */
async function changed(change: () => unknown): Promise<boolean> {
  const look = () => inputsOf([wolf]).get(wolf) ?? new Map();
  const before = look();
  await change();
  return inputsDiffer(before, look());
}

it('sees a save of anything the recipe is made from, and what is new or gone', async () => {
  for (const rel of [
    'assets/_lib/rivets.ts',
    'assets/wolf/tune.json',
    'assets/wolf/neural/abc/record.json',
    'assets/wolf/legs.ts',
  ]) {
    expect([rel, 'saved', await changed(() => put(rel, 'export const r = 22;\n'))]).toEqual([
      rel,
      'saved',
      true,
    ]);
    expect([rel, 'gone', await changed(() => rmSync(join(dir, rel)))]).toEqual([rel, 'gone', true]);
    expect([rel, 'back', await changed(() => put(rel))]).toEqual([rel, 'back', true]);
  }
  put('assets/wolf/legs.ts', "import { r } from '../_lib/rivets.ts';\nexport const l = r;\n");
  expect(await changed(() => rmSync(join(dir, 'assets/wolf/neural'), { recursive: true }))).toBe(
    true,
  );
});

it('sees a file put back with an old time: a checkout or a move', async () => {
  const legs = join(dir, 'assets/wolf/legs.ts');
  utimesSync(legs, 1, 1);
  await Bun.sleep(20);
  // The same size and time, in place and moved in from elsewhere.
  const text = await Bun.file(legs).text();
  expect(await changed(() => utimesSync(put('assets/wolf/legs.ts', text), 1, 1))).toBe(true);
  const away = put('legs.ts', text);
  utimesSync(away, 1, 1);
  expect(await changed(() => renameSync(away, legs))).toBe(true);
});

const KEY = '0123456789abcdef'.repeat(4);

it('does not mind another recipe, a draft or a lock', async () => {
  expect(await changed(() => put('assets/crate/crate.ts', 'export const c = 2;\n'))).toBe(false);
  expect(await changed(() => put('assets/wolf/.t3d-sheet.png.12-Ab12Cd/sheet.png'))).toBe(false);
  for (const lock of [FOLDER_LOCK, requestLock(KEY), requestNote(KEY)])
    expect([lock, await changed(() => put(`assets/wolf/neural/${lock}`))]).toEqual([lock, false]);
  // Any other name with a leading dot may be read by the recipe.
  expect(await changed(() => put('assets/wolf/.mask.png'))).toBe(true);
  expect(await changed(() => put('assets/wolf/neural/.t3d-abc.12-Ab12Cd/abc/record.json'))).toBe(
    false,
  );
});

it('what the build writes into the folder itself is no input; the same path saved later is', async () => {
  const [sheet, manifest] = ['trim_sheet_even_orm.png', 'manifest.json'].map((f) =>
    join(dir, 'assets/wolf', f),
  ) as [string, string];
  const write = (text: string) =>
    writeTogether(
      [
        [sheet, text],
        [manifest, text],
      ],
      manifest,
    );
  expect(await changed(() => write('one'))).toBe(false);
  expect(await changed(() => write('two'))).toBe(false);
  // Still seen beside them, with --out in the recipe's own folder.
  expect(
    await changed(async () => {
      await write('three');
      rmSync(join(dir, 'assets/wolf/tune.json'));
    }),
  ).toBe(true);
  expect(await changed(() => put('assets/wolf/manifest.json', 'by hand'))).toBe(true);
});
