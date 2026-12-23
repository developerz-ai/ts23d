// Every script in package.json answers `--help` and stops at a flag it does not know, before it works.
// Failure first: `bun run shots --help` rendered 60 folders.

import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pkg from '../../package.json';
import { flagProblem, headerOf, optionProblem } from './command.ts';

const files = Object.values(pkg.scripts).flatMap((s) => /scripts\/[\w-]+\.ts/.exec(s)?.[0] ?? []);

/** An empty folder to run in: a script that works where it should have stopped writes nothing here. */
const work = await mkdtemp(join(tmpdir(), 'ts23d-command-'));
afterAll(() => rm(work, { recursive: true, force: true }));

const run = async (file: string, ...flags: string[]) => {
  const cmd = [process.execPath, resolve(file), ...flags];
  const p = Bun.spawn(cmd, { cwd: work, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  return { out, err, code };
};

describe('flagProblem', () => {
  it('names the unknown flag, the closest known one and the rest', () => {
    expect(flagProblem(['wolf', '--forse'], ['--force'])).toMatch(
      /unknown flag --forse\n.*did you mean --force\? known: --force, --help/,
    );
    expect(flagProblem(['-x'], [])).toMatch(/unknown flag -x/);
  });
  it('lets known flags, their values and names through', () => {
    for (const argv of [['--only', 'lint'], ['wolf'], []])
      expect(flagProblem(argv, ['--only'])).toBeUndefined();
  });
  it('refuses a value glued on with =, which no script reads: `verify --only=lint` ran every step', () => {
    expect(flagProblem(['--only=lint'], ['--only'])).toMatch(/not read.*\n.*fix: --only <value>$/);
    expect(flagProblem(['--onyl=lint'], ['--only'])).toMatch(/unknown flag --onyl\n.*--only\?/);
  });
  it('never repeats a value: a URL may carry a password', () => {
    for (const flags of [['--base'], ['--bass'], []])
      expect(flagProblem(['--base=https://me:secret@host/a?b=c'], flags)).not.toMatch(/secret|b=c/);
  });
});

describe('optionProblem', () => {
  const known = ['--bbox', '--out'];
  it('refuses an unknown option, a glued value and a missing one', () => {
    expect(optionProblem(['Q42', '--no-such-flag'], known)).toMatch(/unknown flag --no-such-flag/);
    expect(optionProblem(['Q42', '--out=here'], known)).toMatch(/--out <value>/);
    expect(optionProblem(['--out'], known)).toMatch(/--out has no value/);
    expect(optionProblem(['--out', '--bbox', '1,2'], known)).toMatch(/--out has no value/);
    for (const typo of ['--typo', '-t', '--', '-'])
      expect(optionProblem(['--out', typo], known)).toMatch(/--out has no value/);
  });
  it('takes the next word as the value, a minus in front included', () => {
    expect(optionProblem(['--bbox', '-73.9,40.7,-73.8,40.8', '--out', 'x'], known)).toBeUndefined();
    expect(optionProblem(['--bbox', '-.5,1,2,3'], known)).toBeUndefined();
  });
});

it('reads what follows a bare -- like the rest: `changelog -- --chek` wrote every page', async () => {
  // What it would write from, and what it would replace.
  const pages = {
    'CHANGELOG.md': '# Changelog\n\n## [Unreleased]\n',
    'docs/changelog/README.md': 'old',
  };
  for (const [path, text] of Object.entries(pages)) await Bun.write(join(work, path), text);
  // (Bun drops a `--` right after the script's name; the script sees the second.)
  const typo = await run('scripts/changelog.ts', '--', '--', '--chek');
  for (const [path, text] of Object.entries(pages))
    expect(await Bun.file(join(work, path)).text()).toBe(text);
  expect(typo.code).toBe(2);
  expect(typo.err).toMatch(/did you mean --check/);
  expect((await run('scripts/filesize.ts', '--', '--', '--json')).out).toMatch(/^\{"ok":/);
}, 120_000);

it('answers a wrong flag in JSON where JSON was asked for', async () => {
  const p = await run('scripts/verify.ts', '--json', '--onyl', 'lint');
  expect(p.code).toBe(2);
  expect(JSON.parse(p.out)).toMatchObject({ ok: false, error: expect.stringContaining('--only') });
}, 120_000);

it('the header is the opening comment, whole', () => {
  expect(headerOf('#!/usr/bin/env bun\n// a\n//   b\n\nimport x;\n// c')).toBe('a\n  b');
});

it.concurrent.each([...new Set(files)])(
  '%s: --help explains, an unknown flag stops it',
  async (file) => {
    const [help, bad] = await Promise.all([run(file, '--help'), run(file, '--no-such-flag')]);
    expect(help.code).toBe(0);
    expect(help.out.length).toBeGreaterThan(40);
    expect(bad.code).not.toBe(0);
    expect(`${bad.out}${bad.err}`).toMatch(/unknown (flag|mode)|usage/);
  },
  120_000,
);
