// Which files a folder argument means.

import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { entriesOf } from './entries.ts';
import { importGraph } from './recipe-inputs.ts';

const dir = mkdtempSync(join(tmpdir(), 't3d-entries-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const put = (rel: string, text: string): string => {
  const p = join(dir, rel);
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
  return p;
};
put('assets/_lib/rivets.ts', 'export const r = 1;\n');
put('assets/wolf/wolf.ts', 'export const wolf = 1;\n');
put('assets/wolf/wolf.test.ts', "import './wolf.ts';\n");
put('assets/crate/crate.ts', 'export const c = 1;\n');
put('assets/style.ts', 'export const style = 1;\n');

it('<dir>/<n>/<n>.ts, never _lib, tests or style.ts', () => {
  const e = entriesOf([join(dir, 'assets')]).map((f) => f.slice(dir.length + 1));
  expect(e).toEqual(['assets/crate/crate.ts', 'assets/wolf/wolf.ts']);
});

it('a path through a file names nothing, like one that is not there', () => {
  const through = join(dir, 'assets/wolf/wolf.ts/legs');
  expect(entriesOf([through])).toEqual([through]);
  put('assets/crate/crate.ts', "import '../wolf/wolf.ts/legs.ts';\n");
  expect(importGraph([join(dir, 'assets/crate/crate.ts')]).size).toBeGreaterThan(1);
});

it('an editor lock file (a link to nowhere) and hidden files are not recipes', () => {
  symlinkSync('user@host.1234', join(dir, 'assets/.#style.ts'));
  symlinkSync('/nowhere/fox.ts', join(dir, 'assets/fox.ts'));
  const e = entriesOf([join(dir, 'assets')]).map((f) => f.slice(dir.length + 1));
  expect(e).toEqual(['assets/crate/crate.ts', 'assets/wolf/wolf.ts']);
});
