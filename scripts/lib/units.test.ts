// Naming recipe units on a command line: a typo is refused, and every folder yields both kinds.

import { describe, expect, it } from 'bun:test';
import { rm, symlink } from 'node:fs/promises';
import { recipeFolders } from './files.ts';
import { allUnits, KINDS, pickUnits, type Unit, unitKeys, unitsOf } from './units.ts';

const unit = (kind: Unit['kind'], name: string): Unit => ({
  id: `${kind}:${name}`,
  kind,
  dir: `recipes/${name}`,
  file: `recipes/${name}/${name}.ts`,
  tests: [],
});
const all = [
  unit('gate', 't34'),
  unit('gate', 'wolf'),
  unit('renders', 't34'),
  unit('renders', 'wolf'),
];
const ids = (words: string[]): string[] => pickUnits(all, words).map((u) => u.id);

describe('pickUnits', () => {
  it('refuses a name that is no folder, listing it, even beside a good one', () => {
    expect(() => pickUnits(all, ['gate', 't34', 'wlf'])).toThrow(/'wlf'.*fix:/);
    expect(() => pickUnits(all, ['gate:t35'])).toThrow(/'gate:t35'/);
  });

  it('reads kinds, folders and full ids, alone and together', () => {
    expect(ids([])).toHaveLength(4);
    expect(ids(['gate'])).toEqual(['gate:t34', 'gate:wolf']);
    expect(ids(['gate', 'wolf'])).toEqual(['gate:wolf']);
    expect(ids(['wolf'])).toEqual(['gate:wolf', 'renders:wolf']);
    expect(ids(['gate:t34', 'renders:wolf'])).toEqual(['gate:t34', 'renders:wolf']);
    expect(ids(['gate', 'renders:wolf'])).toEqual(['renders:wolf']);
  });

  it('takes an asset for its folder, and a folder before an asset of the same name', () => {
    const some = [unit('renders', 'face_demo'), unit('renders', 't34'), unit('renders', 'wolf')];
    const dirs = (word: string): string[] => pickUnits(some, [word]).map((u) => u.dir);
    expect(dirs('face_elf')).toEqual(['recipes/face_demo']);
    expect(dirs('t34')).toEqual(['recipes/t34']);
    expect(() => dirs('face_*')).toThrow(/no recipe unit/);
    expect(() => dirs('../wolf')).toThrow(/no recipe unit/);
  });

  it('an asset is the name of a folder in out/: no path to one, no file, no other spelling', async () => {
    const at = 'tmp/units-pick/shed';
    const some = [{ ...unit('renders', 'shed'), dir: at }, unit('renders', 't34')];
    const dirs = (word: string): string[] => pickUnits(some, [word]).map((u) => u.dir);
    try {
      await Bun.write(`${at}/out/t34/hero.png`, '');
      await Bun.write(`${at}/out/mower/hero.png`, '');
      await Bun.write(`${at}/out/notes.md`, '');
      expect(dirs('mower')).toEqual([at]);
      expect(dirs('t34')).toEqual(['recipes/t34']); // the folder, though `shed` has one too
      for (const word of ['.', '..', './mower', 'mower/', 'mower/.', 'notes.md', 'Mower', ''])
        expect(() => dirs(word), `'${word}'`).toThrow(/no recipe unit/);
    } finally {
      await rm('tmp/units-pick', { recursive: true, force: true });
    }
  });
});

it('looks into a folder’s renders once, however many assets are named', () => {
  const looks: string[] = [];
  const assetsIn = (dir: string): string[] => {
    looks.push(dir);
    return dir === 'recipes/wolf' ? ['wolf_a', 'wolf_b', 'wolf_c'] : [];
  };
  const picked = pickUnits(all, ['wolf_a', 'wolf_b', 'wolf_c'], assetsIn);
  expect(picked.map((u) => u.id)).toEqual(['gate:wolf', 'renders:wolf']);
  expect(looks.toSorted()).toEqual(['recipes/t34', 'recipes/wolf']);
});

it('a full id or a folder looks into no renders: another folder’s may be broken', () => {
  const broken = (dir: string): string[] => {
    throw new Error(`${dir}/out cannot be read`);
  };
  for (const word of ['gate:wolf', 'wolf'])
    expect(pickUnits(all, [word], broken).map((u) => u.id)).toContain('gate:wolf');
  expect(() => pickUnits(all, ['wolf_a'], broken)).toThrow('cannot be read');
});

it('an `out` that is a file has no renders; one that cannot be read is an error', async () => {
  const at = 'tmp/units-out';
  const some = ['odd', 'shed'].map((n) => ({ ...unit('renders', n), dir: `${at}/${n}` }));
  try {
    await Bun.write(`${at}/odd/out`, 'a file');
    await Bun.write(`${at}/shed/out/mower/hero.png`, '');
    expect(pickUnits(some, ['mower']).map((u) => u.id)).toEqual(['renders:shed']);
    await rm(`${at}/odd/out`);
    await symlink('out', `${at}/odd/out`); // a link to itself
    expect(() => pickUnits(some, ['mower'])).toThrow('ELOOP');
  } finally {
    await rm(at, { recursive: true, force: true });
  }
});

it('a folder’s tests go to its gate, nested ones too; shared and generated ones to nobody', () => {
  const folders = [
    { dir: 'recipes/t34', file: 'recipes/t34/t34.ts' },
    { dir: 'recipes/t34_kit', file: 'recipes/t34_kit/t34_kit.ts' },
  ];
  const units = unitsOf(folders, [
    'recipes/_lib/wheel.test.ts',
    'recipes/t34/hull/nose.test.ts',
    'recipes/t34/out/t34/x.test.ts',
    'recipes/t34/t34.test.ts',
    'recipes/t34/t34.ts',
    'recipes/t34_kit/t34_kit.test.ts',
  ]);
  expect(units.map((u) => [u.id, u.tests])).toEqual([
    ['gate:t34', ['recipes/t34/hull/nose.test.ts', 'recipes/t34/t34.test.ts']],
    ['gate:t34_kit', ['recipes/t34_kit/t34_kit.test.ts']],
    ['renders:t34', []],
    ['renders:t34_kit', []],
  ]);
});

it('every recipe folder is one unit of each kind', async () => {
  const { folders } = await recipeFolders();
  const units = await allUnits();
  for (const kind of KINDS)
    expect(units.filter((u) => u.kind === kind).map((u) => u.dir)).toEqual(
      folders.map((f) => f.dir),
    );
});

it('a unit’s key covers its tests, and its inputs leave out what shots writes', async () => {
  const dir = 'tmp/units-test/recipes/crate';
  const u = {
    ...unit('gate', 'crate'),
    dir,
    file: `${dir}/crate.ts`,
    tests: [`${dir}/crate.test.ts`],
  };
  try {
    await Bun.write(u.file, 'export const crate = 1;\n');
    await Bun.write(`${dir}/crate.test.ts`, "console.log('a');\n");
    await Bun.write(`${dir}/out/crate/hero.png`, 'one');
    const first = await unitKeys()(u);
    await Bun.write(`${dir}/crate.test.ts`, "console.log('b');\n");
    const tested = await unitKeys()(u);
    expect(tested.key).not.toBe(first.key);
    await Bun.write(`${dir}/out/crate/hero.png`, 'two');
    const rendered = await unitKeys()(u);
    expect(rendered.key).not.toBe(tested.key);
    expect(rendered.inputs).toBe(tested.inputs);
    await Bun.write(`${dir}/README.md`, '# Crate');
    const noted = await unitKeys()(u);
    expect(noted.key).not.toBe(rendered.key);
    expect(noted.inputs).toBe(tested.inputs);
  } finally {
    await rm('tmp/units-test', { recursive: true, force: true });
  }
});
