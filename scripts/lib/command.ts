// The first line of every script here that somebody runs by hand: `--help` prints the script's own
// header comment, and a flag it does not know stops it before any work. Without this
// `bun run shots --help` rendered the whole gallery, and `--forse` was ignored in silence.

import { basename } from 'node:path';
import { closestName } from '../../src/core/index.ts';

/** The comment a source file opens with, without its slashes. */
export function headerOf(source: string): string {
  const rows = source.replace(/^#!.*\n/, '').split('\n');
  const end = rows.findIndex((r) => !r.startsWith('//'));
  return rows
    .slice(0, end < 0 ? rows.length : end)
    .map((r) => r.replace(/^\/\/ ?/, ''))
    .join('\n');
}

/** What is wrong with the flags in `argv`, or undefined. What follows a bare `--` is not looked at. */
export function flagProblem(argv: readonly string[], flags: readonly string[]): string | undefined {
  const own = argv.includes('--') ? argv.slice(0, argv.indexOf('--')) : argv;
  const bad = own.find((a) => /^-/.test(a) && !flags.includes(a));
  if (bad === undefined) return undefined;
  const [name = bad, value = ''] = bad.split('=');
  // (The scripts read the next word: `verify --only=lint` ran the whole gate.)
  if (flags.includes(name))
    return `${bad} is not read: a value goes after a space\n  fix: ${name} ${value}`.trimEnd();
  const near = closestName(name, flags);
  const known = [...flags, '--help'].join(', ');
  return `unknown flag ${name}\n  fix: ${near ? `did you mean ${near}? ` : ''}known: ${known}`;
}

/** Call first in a script's `import.meta.main` branch, with every flag the script reads. */
export async function command(main: ImportMeta, flags: readonly string[] = []): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.some((a) => a === '--help' || a === '-h')) {
    console.log(headerOf(await Bun.file(main.path).text()));
    process.exit(0);
  }
  const problem = flagProblem(argv, flags);
  if (problem === undefined) return;
  console.error(`✗ ${basename(main.path, '.ts')}: ${problem}`);
  process.exit(2);
}
