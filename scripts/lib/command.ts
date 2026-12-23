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

/** What is wrong with the flags in `argv`, or undefined. A value is never repeated: it may be a secret. */
export function flagProblem(argv: readonly string[], flags: readonly string[]): string | undefined {
  const bad = argv.find((a) => /^-/.test(a) && !flags.includes(a));
  if (bad === undefined) return undefined;
  const name = bad.split('=', 1)[0] ?? bad;
  // (The scripts read the next word: `verify --only=lint` ran the whole gate.)
  if (flags.includes(name))
    return `${name}=… is not read: a value goes after a space\n  fix: ${name} <value>`;
  const near = closestName(name, flags);
  const known = [...flags, '--help'].join(', ');
  return `unknown flag ${name}\n  fix: ${near ? `did you mean ${near}? ` : ''}known: ${known}`;
}

/** The same for options that each take the next word; of those with a minus only a number is one (a longitude). */
export function optionProblem(
  argv: readonly string[],
  options: readonly string[],
): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i] ?? '';
    if (!word.startsWith('-')) continue;
    if (!options.includes(word)) return flagProblem([word], options);
    const value = argv[++i];
    if (value === undefined || /^-(?![\d.])/.test(value))
      return `${word} has no value\n  fix: ${word} <value>`;
  }
  return undefined;
}

/**
 * Call first in a script's `import.meta.main` branch, with every flag the script reads. Out of
 * `process.argv` goes a bare `--` (npm's habit: `bun run verify -- --only lint`), so that what is
 * checked here is what the script reads.
 */
export async function command(main: ImportMeta, flags: readonly string[] = []): Promise<void> {
  const dashes = process.argv.indexOf('--', 2);
  if (dashes > 0) process.argv.splice(dashes, 1);
  const argv = process.argv.slice(2);
  if (argv.some((a) => a === '--help' || a === '-h')) {
    console.log(headerOf(await Bun.file(main.path).text()));
    process.exit(0);
  }
  const error = flagProblem(argv, flags);
  if (error === undefined) return;
  if (flags.includes('--json') && argv.includes('--json'))
    console.log(JSON.stringify({ ok: false, error }));
  else console.error(`✗ ${basename(main.path, '.ts')}: ${error}`);
  process.exit(2);
}
