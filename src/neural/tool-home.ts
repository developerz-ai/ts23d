// Where a tool adapter looks for its executable when the caller names none: the pinned one that
// `t3d setup tools` puts under $TS23D_HOME (default ~/.ts23d; a leading `~/` is the home directory,
// as `t3d doctor` reads it), else the plain name on PATH. Resolved on first use, so the library
// imports where there is no file system. `probedTool` keeps what an adapter read from the program it
// found (its version enters the cache key) and refuses a result once another file is at its path.

import { failed } from './wire-errors.ts';

/** `rel` under $TS23D_HOME, absolute. */
export async function tierFile(rel: string): Promise<string> {
  const { homedir } = await import('node:os');
  const { join, resolve } = await import('node:path');
  const env = globalThis.process?.env['TS23D_HOME'] || join(homedir(), '.ts23d');
  const home = env === '~' ? homedir() : env.startsWith('~/') ? join(homedir(), env.slice(2)) : env;
  return join(resolve(home), rel);
}

/** The first of `list` that exists, else the last (a name on PATH). */
export async function firstExe(list: readonly string[]): Promise<string> {
  const { access } = await import('node:fs/promises');
  for (const exe of list.slice(0, -1))
    if (
      await access(exe).then(
        () => true,
        () => false,
      )
    )
      return exe;
  return list.at(-1) ?? '';
}

/** `given`, else the one `t3d setup tools` installed at `rel`, else `name` on PATH. */
export const toolExe = async (
  given: string | undefined,
  rel: string,
  name: string,
): Promise<string> => given ?? firstExe([await tierFile(rel), name]);

/** What tells the program at `exe` from another one put there: '' where no file is found. A link and
 *  the file behind it both count; the change time moves with every replacement, also a copy that
 *  keeps the old dates. (A module upgraded inside the same Python is not seen.) */
async function fileId(exe: string): Promise<string> {
  const { lstat, stat } = await import('node:fs/promises');
  const { delimiter, join } = await import('node:path');
  const named = /[\\/]/.test(exe)
    ? [exe]
    : (process.env['PATH'] ?? '').split(delimiter).map((dir) => join(dir, exe));
  for (const path of named) {
    const found = await Promise.all([lstat(path), stat(path)]).catch(() => undefined);
    if (found?.[1].isFile())
      return [path, ...found.flatMap((s) => [s.dev, s.ino, s.size, s.ctimeMs])].join(' ');
  }
  return '';
}

export interface Probed<T> {
  /** Path or name of the program. */
  readonly exe: string;
  /** What `probe` read from it. */
  readonly value: T;
  /** Refuse a result when the program was replaced since the probe: it may be the new one's. */
  unchanged(): Promise<void>;
}

export interface ProbedTool<T> {
  /** Probed now when it was not yet, or when another program is at its path. */
  fresh(): Promise<Probed<T>>;
  /** As last probed: a job runs under the version its cache key was made from. */
  last(): Promise<Probed<T>>;
}

/** The program `find` names, probed on first use; a probe that fails is made again next time. */
export function probedTool<T>(
  tool: string,
  find: () => Promise<string>,
  probe: (exe: string) => Promise<T>,
): ProbedTool<T> {
  let now: Promise<Probed<T> & { same(): Promise<boolean> }> | undefined;
  const drop = (p: typeof now): void => {
    if (now === p) now = undefined;
  };
  const last = () => {
    if (now) return now;
    const made = (async () => {
      const exe = await find();
      const id = await fileId(exe); // before the probe: one put there meanwhile counts as another
      const same = async (): Promise<boolean> => (await fileId(exe)) === id;
      const unchanged = async (): Promise<void> => {
        if (await same()) return;
        drop(made);
        failed(
          `${tool} at '${exe}' was replaced while the job ran: its result may be of either version`,
          'run it again: the version is read anew',
        );
      };
      return { exe, value: await probe(exe), same, unchanged };
    })();
    now = made;
    made.catch(() => drop(made));
    return made;
  };
  return {
    last,
    fresh: async () => {
      const had = now;
      if (had && !(await had.then((p) => p.same()).catch(() => true))) drop(had);
      return last();
    },
  };
}
