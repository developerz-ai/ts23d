// One holder at a time for something two t3d processes must not do at once, by name (a path). The
// lock is SQLite's own on an empty file: the kernel drops it when its owner dies, so there is no
// stale lock to detect. The files live in $TS23D_HOME/locks, not in the temp folder: two agents may
// have a TMPDIR each, and in a shared one anybody could make the folder first. A paid task's id
// waits under the same home (neural/pending-store.ts), so whoever shares one shares the other.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tierPaths } from './tier-paths.ts';

const RETRY_MS = 40;

const lockFile = (name: string): string => {
  const dir = join(tierPaths(process.env).home, 'locks');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return join(dir, `${Bun.hash(name).toString(16)}.lock`);
};

const isBusy = (e: unknown): boolean =>
  String((e as { code?: unknown } | null)?.code ?? '').startsWith('SQLITE_BUSY');

export interface LockWait {
  /** Give up after this long, with this error. */
  readonly giveUpMs: number;
  readonly gaveUp: () => Error;
  /** The lock cannot be made (a home that is not writable): throw, or return to go on without. */
  readonly noLock: (why: string) => void;
  /** Called once, when someone else holds it. */
  readonly waiting?: () => void;
}

/** Run `task` while no other process (or task of this one) holds `name`. Never nest one name. */
export async function withLock<T>(name: string, o: LockWait, task: () => Promise<T>): Promise<T> {
  const { Database } = await import('bun:sqlite');
  const open = () => {
    try {
      const db = new Database(lockFile(name), { create: true });
      db.run('PRAGMA busy_timeout = 0');
      return db;
    } catch (e) {
      o.noLock(e instanceof Error ? e.message : String(e));
      return undefined;
    }
  };
  const db = open();
  if (!db) return task();
  try {
    const start = performance.now();
    for (let first = true; ; first = false) {
      try {
        db.run('BEGIN IMMEDIATE');
        break;
      } catch (e) {
        if (!isBusy(e)) throw e;
        if (performance.now() - start > o.giveUpMs) throw o.gaveUp();
        if (first) o.waiting?.();
        await Bun.sleep(RETRY_MS);
      }
    }
    return await task();
  } finally {
    db.close();
  }
}
