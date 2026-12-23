// The checks a `t3d` line gets before the library loads: is there a command, does it exist, does
// it know these flags, is there a recipe. So a typo answers at once, with the line put right.
// Values are args.ts's job. Commands with a parser of their own (init, queue, …) check themselves.

import type { Ts23dError } from '../core/index.ts';
import { likeHere } from './entries.ts';
import { FLAG_HELP, type FlagName } from './flag-help.ts';
import { SWITCHES, usage, VALUED } from './flags.ts';
import { COMMANDS, commandHelp } from './help.ts';
import { shellLine, unknownWord } from './suggest.ts';

/** Words agents try for a command that has another name. */
const MEANT: Readonly<Record<string, string>> = {
  check: 'build',
  compile: 'build',
  create: 'new',
  error: 'explain',
  generate: 'neural',
  install: 'setup',
  measure: 'blueprint',
  preview: 'shot',
  qa: 'build',
  render: 'hero',
  scaffold: 'new',
  test: 'build',
  validate: 'build',
  watch: 'build',
};

function badCommand(cmd: string, argv: readonly string[]): Ts23dError {
  if (cmd.startsWith('-')) {
    // The leading flags, each with its value, go behind the rest of the line.
    let at = 0;
    while (argv[at]?.startsWith('-')) at += VALUED.includes(argv[at] ?? '') ? 2 : 1;
    const [flags, rest] = [argv.slice(0, at), argv.slice(at)];
    const known = COMMANDS.includes(rest[0] ?? '') ? rest : ['build', ...rest];
    return usage(
      `the line starts with ${cmd}, not with a command`,
      `put the command first: ${shellLine([...known, ...flags])}`,
    );
  }
  if (/[/\\]|\.ts$/.test(cmd))
    return usage(`"${cmd}" is a path, not a command`, `build it: ${shellLine(['build', ...argv])}`);
  const near = Object.hasOwn(MEANT, cmd) ? MEANT[cmd] : undefined;
  return unknownWord('command', cmd, COMMANDS, argv, near);
}

/** Positional arguments of a shared-parser line; undefined when its last flag lacks its value. */
function positional(argv: readonly string[]): string[] | undefined {
  const out: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (VALUED.includes(a)) {
      if (++i >= argv.length) return undefined;
    } else if (!a.startsWith('-')) out.push(a);
  }
  return out;
}

/** Throws T3D_CLI_USAGE for a line that cannot run whatever its values are. */
export function checkLine(argv: readonly string[]): void {
  const [cmd] = argv;
  if (cmd === undefined) {
    const recipe = likeHere('recipes/t34/t34.ts');
    const first = shellLine(recipe ? ['build', recipe] : ['new', 'oil_drum']);
    throw usage(
      'no command given',
      `${first}   (commands: ${COMMANDS.join(', ')}; t3d --help says what each does)`,
    );
  }
  const help = commandHelp(cmd);
  if (!help) throw badCommand(cmd, argv);
  if (!help.flags) return;
  const known = [...SWITCHES, ...VALUED];
  const here = [...help.flags, '--json', '--help', '--no-wait', '--max-wait'];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a.startsWith('-') && !known.includes(a)) throw unknownWord('flag', a, here, argv);
    if (a === '--watch' && cmd !== 'build')
      throw usage(
        `--watch works with t3d build only, not t3d ${cmd}`,
        `rebuild on save: ${shellLine(['build', ...argv.slice(1)])}`,
      );
    if (VALUED.includes(a)) i++;
  }
  // `t3d neural` takes ls or run first, and says so itself.
  if (cmd !== 'neural' && positional(argv)?.length === 0) {
    const recipe = likeHere(help.examples[0]?.[0].split(' ')[0] ?? '');
    throw usage(
      `t3d ${cmd} needs at least one recipe file`,
      recipe
        ? `pass one: ${shellLine([cmd, recipe, ...argv.slice(1)])}`
        : `there is none here yet; make one: ${shellLine(['new', 'oil_drum'])}`,
    );
  }
}

/** Known flags on the line that `cmd` never reads, each with the commands that do. */
export function idleFlags(argv: readonly string[]): string[] {
  const help = commandHelp(argv[0] ?? '');
  if (!help?.flags) return [];
  const read: readonly string[] = help.flags;
  // --profile only sets defaults, so it is harmless anywhere.
  const always = ['--json', '--profile'];
  const notes: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i] ?? '';
    const value = VALUED.includes(a) ? argv[++i] : undefined;
    if (!Object.hasOwn(FLAG_HELP, a) || read.includes(a) || always.includes(a)) continue;
    const users = COMMANDS.filter((c) => {
      const flags: readonly string[] | undefined = commandHelp(c)?.flags;
      return flags?.includes(a as FlagName);
    });
    notes.push(
      `note: t3d ${argv[0]} does not read ${value === undefined ? a : `${a} ${value}`} (read by: ${users.join(', ')})`,
    );
  }
  return notes;
}
