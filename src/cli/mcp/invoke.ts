// Run one `t3d` command with --json for an MCP tool and return its envelope, so every tool takes the
// same path (and gets the same codes and fixes) as the CLI. Each call is a process of its own: a
// module is imported once per process and materials are registered once, so a server that ran
// recipes itself kept answering with the recipe as it was at the first call, whatever the agent
// edited since. It also gives a call's memory back. The command's human lines go to stderr.
// Calls are serialised: two builds into one --out would race for the same files.

import { Ts23dError } from '../../core/index.ts';
import { cliEntry } from '../package-root.ts';
import type { ErrorJson } from '../report.ts';

export interface Envelope {
  readonly ok: boolean;
  readonly data?: unknown;
  readonly error?: ErrorJson;
}

/** Runs `t3d <argv…>` in `cwd` and resolves to what it printed on stdout. */
export type Cli = (argv: readonly string[], cwd: string) => Promise<string>;

export const childCli: Cli = async (argv, cwd) => {
  const p = Bun.spawn([process.execPath, cliEntry(), ...argv], {
    cwd,
    env: process.env, // as it is now: Bun's default is what this process was started with
    // The server's stdin is the client's messages: the command must not read them.
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [text] = await Promise.all([new Response(p.stdout).text(), p.exited]);
  return text;
};

let queue: Promise<unknown> = Promise.resolve();

/** Run after every call queued before it; a failing call does not block the next. */
function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

function parse(stdout: string, argv: readonly string[]): Envelope {
  const lines = stdout.split('\n').filter((l) => l.trim() !== '');
  try {
    const env: unknown = JSON.parse(lines.at(-1) ?? '');
    if (env && typeof env === 'object' && typeof (env as { ok?: unknown }).ok === 'boolean')
      return env as Envelope;
  } catch {
    // Not JSON: fall through to the coded error below.
  }
  throw new Ts23dError('T3D_RECIPE_THREW', {
    cause: `t3d ${argv[0] ?? ''} --json printed no envelope (${lines.length} line(s) on stdout): it ended early`,
    fix: 'run the same command in a shell with --json to see why (out of memory is the usual reason: build one asset, or --lods 0); open an issue if it persists',
  });
}

/** The envelope of `t3d <argv…> --json` run in `cwd`. */
export const invoke = (
  argv: readonly string[],
  cwd: string,
  cli: Cli = childCli,
): Promise<Envelope> => serial(async () => parse(await cli([...argv, '--json'], cwd), argv));
