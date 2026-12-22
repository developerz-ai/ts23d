// `t3d` dispatch: argv → exit code, so it is testable in-process.
// Exit: 0 ok · 1 QA findings or a coded error · 2 usage (T3D_CLI_USAGE).
// This file loads nothing but text helpers: help, version and a refused line answer at once, and
// each command's module (with the library it needs) is imported when that command runs. The import
// paths are literals, so the bundler splits dist/ along them and the tier check reads them.

import { isTs23dError, Ts23dError } from '../core/index.ts';
import { checkLine, idleFlags } from './check-line.ts';
import { SWITCHES } from './flags.ts';
import { helpText, metaOf, versionOf } from './help.ts';
import { stripQueueFlags } from './queue/needs.ts';
import { envelope, jsonStdout, printError } from './report.ts';

/** A command: its arguments (without its name), and whether stdout carries only the envelope. */
type Main = (argv: readonly string[], json: boolean) => number | Promise<number>;

/** Commands with a parser of their own; every other one reads recipes (recipe-run.ts). */
const MAINS: Readonly<Record<string, Main>> = {
  blender: async (a, json) => (await import('./blender-review-cmd.ts')).blenderMain(a, json),
  concept: async (a, json) => (await import('./concept-cli.ts')).conceptCli(a, json),
  doctor: async (a, json) => (await import('./doctor-cmd.ts')).doctorMain(a, json),
  explain: async (a, json) => (await import('./explain-cmd.ts')).explainMain(a, json),
  init: async (a, json) => (await import('./init-cmd.ts')).initMain(a, json),
  mcp: async (a) => (await import('./mcp/server.ts')).mcpMain(a),
  new: async (a, json) => (await import('./new-cmd.ts')).newMain(a, json),
  plan: async (a, json) => (await import('./plan-cmd.ts')).planMain(a, json),
  queue: async (a, json) => (await import('./queue/index.ts')).queueMain(a, json),
  server: async (a, json) => (await import('./server-cmd.ts')).serverMain(a, json),
  setup: async (a, json) => (await import('./setup-cmd.ts')).setupMain(a, json),
};

/** A throw outside any recipe (texture cache, disk) still leaves with a code and a fix. */
function outside(e: unknown): Ts23dError {
  if (isTs23dError(e)) return e;
  return new Ts23dError('T3D_RECIPE_THREW', {
    cause: `t3d failed outside a recipe: ${e instanceof Error ? e.message : String(e)}`,
    fix: 'check the files t3d reads and writes (.ts23d/, --out); if it persists, open an issue with the command line',
  });
}

/** t3d's own part of the line: after a `--` come the words of the command `t3d queue` starts. */
const own = (argv: readonly string[]): readonly string[] =>
  argv.includes('--') ? argv.slice(0, argv.indexOf('--')) : argv;

/** `--out=dir` → `--out dir`: every parser reads the two-word form. */
const spaced = (argv: readonly string[]): string[] => {
  const mine = own(argv);
  const split = mine.flatMap((a) => {
    const m = /^(--[a-z][a-z-]*)=(.*)$/s.exec(a);
    return m?.[1] && m[2] !== undefined && !SWITCHES.includes(m[1]) ? [m[1], m[2]] : [a];
  });
  return [...split, ...argv.slice(mine.length)];
};

export async function run(typed: readonly string[]): Promise<number> {
  const argv = spaced(typed);
  const json = own(argv).includes('--json');
  // Under --json stdout carries only the envelope: human lines (and recipes' logs) go to stderr.
  const restore = json ? jsonStdout() : () => {};
  try {
    const asked = metaOf(own(argv));
    if (asked) {
      const text = asked.ask === 'help' ? helpText(asked.topic) : await versionOf();
      if (json) envelope(true, asked.ask === 'help' ? { help: text } : { version: text });
      else console.log(text);
      return 0;
    }
    if (argv.length === 0) console.error(`${helpText()}\n`);
    // A line that cannot run is refused before the queue and before the library loads.
    const line = stripQueueFlags(argv).rest;
    checkLine(line);
    for (const note of idleFlags(line)) console.error(note);
    const { queued } = await import('./queue/index.ts');
    return await queued(argv, (rest) => dispatch(rest, json));
  } catch (e) {
    return printError(outside(e), json);
  } finally {
    restore();
  }
}

async function dispatch(argv: readonly string[], json: boolean): Promise<number> {
  const [cmd = '', ...rest] = argv;
  const main = Object.hasOwn(MAINS, cmd) ? MAINS[cmd] : undefined;
  if (main) return main(rest, json);
  if (cmd === 'build' && argv.includes('--watch'))
    return (await import('./watch.ts')).watchMain(argv);
  return (await import('./recipe-run.ts')).runRecipes(argv, json);
}
