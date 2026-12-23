// `t3d` help text. `t3d --help`: a short overview, one line per command, the daily loop first.
// `t3d <command> --help`: that command's usage, detail, the flags it reads and two examples. The
// text is data (help-recipes.ts, help-tools.ts, flag-help.ts). The CLI requires Bun
// (`bunx -p @developerz.ai/ts23d t3d …`); the library runs under Node too.
// Nothing here loads the library: help, version and a typo answer at once.

import { join } from 'node:path';
import { Ts23dError } from '../core/index.ts';
import { flagRows, rows, wrap } from './flag-help.ts';
import { RECIPE_HELP } from './help-recipes.ts';
import { TOOL_HELP } from './help-tools.ts';
import type { CommandHelp, Group } from './help-types.ts';
import { packageRoot } from './package-root.ts';
import { needOf } from './queue/needs.ts';
import { runnable } from './runnable.ts';
import { unknownWord } from './suggest.ts';

const COMMAND_HELP: Readonly<Record<string, CommandHelp>> = { ...RECIPE_HELP, ...TOOL_HELP };

export const COMMANDS: readonly string[] = Object.keys(COMMAND_HELP);

export const commandHelp = (name: string): CommandHelp | undefined =>
  Object.hasOwn(COMMAND_HELP, name) ? COMMAND_HELP[name] : undefined;

const GROUPS: Readonly<Record<Group, string>> = {
  loop: 'daily loop',
  look: 'look closer, measure',
  project: 'start',
  ai: 'AI tiers (optional; builds never call a model)',
  machine: 'machine',
};

const EXIT =
  'exit: 0 ok · 1 QA findings or a coded error (T3D_*, each with its fix) · 2 usage error (T3D_CLI_USAGE)';

function overview(): string {
  const width = Math.max(...COMMANDS.map((c) => c.length));
  const group = (g: Group): string => {
    const of = Object.entries(COMMAND_HELP).filter(([, h]) => h.group === g);
    return `${GROUPS[g]}\n${rows(
      of.map(([name, h]) => [name, h.summary] as const),
      width,
    )}`;
  };
  return [
    't3d: TypeScript recipes → game-ready GLB, checked and rendered',
    'usage: bun run t3d <command> [recipe.ts…] [flags]   (requires Bun)',
    'flags, detail and examples: bun run t3d <command> --help',
    ...(Object.keys(GROUPS) as Group[]).map((g) => `\n${group(g)}`),
    '',
    'every command: --json (one envelope on stdout; t3d mcp speaks MCP there) · --help · --version',
    EXIT,
    'first asset: bun run t3d new crate → the build line it prints → READ out/crate/sheet.png',
  ].join('\n');
}

/** Commands that take their turn in the machine queue read its two flags too. */
const queues = (cmd: string): boolean =>
  [[cmd], [cmd, 'run'], [cmd, 'review']].some((line) => needOf(line, 1) !== undefined);

function commandText(cmd: string, h: CommandHelp): string {
  const flags = [
    ...(h.own ?? []),
    ...flagRows([
      ...(h.flags ?? []),
      ...(queues(cmd) ? (['--no-wait', '--max-wait'] as const) : []),
      '--json',
      '--help',
    ]),
  ];
  const examples = h.examples.map(
    ([line, why]) => `  bun run t3d ${`${cmd} ${line}`.trim()}\n      ${runnable(why)}`,
  );
  return [
    `usage: bun run t3d ${cmd} ${h.usage}   (requires Bun)`,
    `\n${wrap(runnable(h.detail), 0)}`,
    `\nflags\n${rows(flags)}`,
    `\nexamples\n${examples.join('\n')}`,
    `\n${EXIT}`,
  ].join('\n');
}

/** The overview, or one command's help. */
export function helpText(topic?: string): string {
  const one = topic === undefined ? undefined : commandHelp(topic);
  return topic === undefined || !one ? overview() : commandText(topic, one);
}

/**
 * What a line that only asks about `t3d` wants: `help [cmd]`, `--help` / `-h` anywhere, or
 * `--version`; undefined when it is a command to run. An unknown topic is T3D_CLI_USAGE.
 */
export function metaOf(
  argv: readonly string[],
): { readonly ask: 'version' } | { readonly ask: 'help'; readonly topic?: string } | undefined {
  if (argv.includes('--version')) return { ask: 'version' };
  const [first, ...rest] = argv;
  if (first !== 'help' && !argv.some((a) => a === '--help' || a === '-h')) return undefined;
  const topic = (first === 'help' ? rest : argv).find((a) => !a.startsWith('-'));
  if (topic === undefined) return { ask: 'help' };
  if (!COMMANDS.includes(topic)) throw unknownWord('command', topic, COMMANDS, [topic, '--help']);
  return { ask: 'help', topic };
}

/** This package's version. */
export async function versionOf(): Promise<string> {
  const file = join(packageRoot(), 'package.json');
  const { version } = (await Bun.file(file).json()) as { version?: unknown };
  if (typeof version === 'string') return version;
  throw new Ts23dError('T3D_CLI_USAGE', {
    cause: `${file} has no version`,
    fix: 'reinstall the package: bun add @developerz.ai/ts23d',
  });
}
