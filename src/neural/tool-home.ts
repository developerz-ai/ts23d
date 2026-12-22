// Where a tool adapter looks for its executable when the caller names none: the pinned one that
// `t3d setup tools` puts under $TS23D_HOME (default ~/.ts23d; a leading `~/` is the home directory,
// as `t3d doctor` reads it), else the plain name on PATH. Resolved on first use, so the library
// imports where there is no file system.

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
