// Every script in package.json answers `--help` and stops at a flag it does not know, before it works.
// Failure first: `bun run shots --help` rendered 60 folders.

import { describe, expect, it } from 'bun:test';
import pkg from '../../package.json';
import { flagProblem, headerOf } from './command.ts';

const files = Object.values(pkg.scripts).flatMap((s) => /scripts\/[\w-]+\.ts/.exec(s)?.[0] ?? []);

const run = async (file: string, flag: string) => {
  const p = Bun.spawn(['bun', file, flag], { stdout: 'pipe', stderr: 'pipe' });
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
  it('lets known flags, their values, names and everything after -- through', () => {
    for (const argv of [['--only', 'lint'], ['wolf'], ['--', '--anything'], []])
      expect(flagProblem(argv, ['--only'])).toBeUndefined();
  });
  it('refuses a value glued on with =, which no script reads: `verify --only=lint` ran every step', () => {
    expect(flagProblem(['--only=lint'], ['--only'])).toMatch(/not read.*\n.*fix: --only lint$/);
    expect(flagProblem(['--onyl=lint'], ['--only'])).toMatch(/unknown flag --onyl\n.*--only\?/);
  });
});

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
  60_000,
);
