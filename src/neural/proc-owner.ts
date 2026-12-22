// Is the process that left a file behind still running? A pid alone proves nothing (it is reused),
// so an owner is a pid with its kernel start time from /proc; where there is no /proc only
// `kill(pid, 0)` is left. Used by the Blender session lock and by the marker of a paid create.

export interface ProcOwner {
  readonly pid: number;
  /** Field 22 of /proc/<pid>/stat; absent where there is no /proc. */
  readonly startTime?: string;
}

/** When `pid` started, in the kernel's ticks since boot; undefined when it (or /proc) is absent. */
export async function procStartTime(pid: number, proc = '/proc'): Promise<string | undefined> {
  const { readFile } = await import('node:fs/promises');
  const stat = await readFile(`${proc}/${pid}/stat`, 'utf8').catch(() => undefined);
  // The command name may hold spaces and parentheses: count from after its closing one.
  return stat?.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
}

export const hasProc = async (proc: string): Promise<boolean> =>
  (await procStartTime(process.pid, proc)) !== undefined;

export const signalZero = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export async function ownerAlive(o: ProcOwner): Promise<boolean> {
  if (await hasProc('/proc')) return (await procStartTime(o.pid)) === o.startTime;
  return signalZero(o.pid);
}

/** This process, as an owner others can check. */
export async function thisOwner(): Promise<ProcOwner> {
  const startTime = await procStartTime(process.pid);
  return { pid: process.pid, ...(startTime ? { startTime } : {}) };
}
