// The gallery compiles recipes in the visitor's browser. That each recipe can is proven by its gate
// (scripts/lib/unit-browser.ts), which runs again when the recipe or the library changes. Here is what
// that cannot see, a change of the site itself: its worker, stand-ins, aliases and globs, met by one
// plain recipe and by every recipe with model outputs, which are fetched, hashed and unpacked first.

import { expect, it } from 'bun:test';
import {
  type Asked,
  asksOf,
  compileInBrowser,
  globbed,
  RECIPES,
  siteGlobs,
} from '../browser-run.ts';
import { scanNeural } from '../media-scan.ts';

/** The folders whose recipes read committed model outputs. */
const hybrids = (): string[] => Object.keys(scanNeural(RECIPES)).sort();
/** The assets of a folder that the gallery shows: those with committed renders. */
const shown = (folder: string): string[] =>
  [...new Bun.Glob(`${folder}/out/*/manifest.json`).scanSync({ cwd: RECIPES })]
    .map((f) => f.split('/')[2] ?? '')
    .sort();

it('takes the recipes that the globs of recipe-modules.ts take, and no other', () => {
  const all = globbed(['../../../recipes/*/*.ts', '!../../../recipes/*/*.test.ts']);
  expect(all).toContain('dragon_hybrid/dragon_hybrid.ts');
  const without = globbed(['../../../recipes/*/*.ts', '!../../../recipes/*_hybrid/**']);
  expect(without).toContain('oak/oak.ts');
  expect(without.filter((f) => f.includes('_hybrid'))).toEqual([]);
  expect(() => globbed(['../../src/*.ts'])).toThrow('outside');
});

it('finds every recipe with committed renders: one that the globs leave out has a page that fails', async () => {
  const files = new Set(globbed(await siteGlobs()));
  const folders = [...new Bun.Glob('*/out/*/manifest.json').scanSync({ cwd: RECIPES })].map(
    (f) => f.split('/')[0] ?? '',
  );
  expect(folders).toContain('oak');
  expect(folders.filter((f) => !files.has(`${f}/${f}.ts`))).toEqual([]);
});

it('asks for what the page can ask: both tiers where it has a switch, one where it has none', () => {
  const told = (folder: string): unknown[] =>
    asksOf({ folder, assets: [folder], lods: [2] }).map(({ request: { target }, tier }) => [
      'neural' in target,
      tier,
    ]);
  expect(told('ranger')).toEqual([
    [true, 'model tier'],
    [false, 'CPU tier'],
  ]);
  expect(told('wolf_hybrid')).toEqual([[true, undefined]]);
  expect(told('oak')).toEqual([[false, undefined]]);
});

it(
  'compiles a plain recipe and every one with model outputs without Buffer, process or node:zlib',
  async () => {
    const models = hybrids();
    expect(models).toContain('dragon_hybrid');
    const asked: Asked[] = [
      { folder: 'signal_gantry', assets: shown('signal_gantry'), lods: [0, 1, 2] },
      // One LOD unpacks what they all read, and three take 40 s; the recipe's gate compiles the others.
      ...models.map((folder): Asked => ({ folder, assets: shown(folder), lods: [2] })),
    ];
    const { compiled } = await compileInBrowser(asked, {
      node: Bun.which('node'),
      // Half a minute on a quiet desktop. This ends a run that hangs, not one on a busy machine.
      deadline: 10 * 60_000,
    });
    expect(compiled.filter((c) => c.error !== undefined)).toEqual([]);
    expect(
      compiled.map((c) => `${c.asset}@${c.lod}${c.tier === 'CPU tier' ? ' cpu' : ''}`),
    ).toEqual([
      ...['signal_gantry', 'signal_gantry_4'].flatMap((name) =>
        [0, 1, 2].map((l) => `${name}@${l}`),
      ),
      ...models.flatMap((name) => [
        `${name}@2`,
        ...(name.endsWith('_hybrid') ? [] : [`${name}@2 cpu`]),
      ]),
    ]);
    expect(compiled.every((c) => c.triangles > 100)).toBe(true);
  },
  11 * 60_000,
);
