// One holder at a time for something two t3d processes must not do at once. The lock is SQLite's own
// on an empty file: the kernel drops it when its owner dies, so there is no stale lock to detect.
// The file is there while someone holds it or waits. Its holder removes it before letting go, and
// whoever then gets the removed file sees that it is no longer the one at that path and starts over:
// so two never hold it. (Windows does not remove a file that is open; there it stays, empty.)

import type { Database } from 'bun:sqlite';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tierPaths } from './tier-paths.ts';

const RETRY_MS = 40;

/**
 * A lock file by name for what everyone who shares a home shares: a paid task's id waits under the
 * same one (neural/pending-store.ts). Not in the temp folder: two agents may have a TMPDIR each,
 * and in a shared one anybody could make the folder first.
 */
export const homeLock = (name: string): string =>
  join(tierPaths(process.env).home, 'locks', `${Bun.hash(name).toString(16)}.lock`);

const isBusy = (e: unknown): boolean =>
  String((e as { code?: unknown } | null)?.code ?? '').startsWith('SQLITE_BUSY');

export interface LockWait {
  /** Give up after this long, with this error. */
  readonly giveUpMs: number;
  readonly gaveUp: () => Error;
  /** No lock can be had (a folder that is not writable, a drive without file locks): throw, or
   *  return to go on without. */
  readonly noLock: (why: string) => void;
  /** Called once, when someone else holds it. */
  readonly waiting?: () => void;
}

/** An open connection that holds the lock on `file`; undefined when none can be made. */
async function hold(file: string, o: LockWait): Promise<Database | undefined> {
  const sqlite = await import('bun:sqlite');
  const start = performance.now();
  let told = false;
  for (;;) {
    let db: Database | undefined;
    let mine = false;
    try {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      db = new sqlite.Database(file, { create: true });
      db.run('PRAGMA busy_timeout = 0');
      db.run('PRAGMA journal_mode = MEMORY'); // no second file beside it
      mine = begin(db);
    } catch (e) {
      db?.close();
      o.noLock(e instanceof Error ? e.message : String(e));
      return undefined;
    }
    try {
      while (!mine) {
        if (performance.now() - start > o.giveUpMs) throw o.gaveUp();
        if (!told) o.waiting?.();
        told = true;
        await Bun.sleep(RETRY_MS);
        mine = begin(db);
      }
      const moved = new Int32Array(2); // Bun wants 8 bytes, SQLite writes the first 4
      db.fileControl(sqlite.constants.SQLITE_FCNTL_HAS_MOVED, moved);
      if (moved[0] === 0) return db;
    } catch (e) {
      db.close();
      throw e;
    }
    db.close(); // its last holder removed it: open the one that is there now
  }
}

/** Take the lock; false while someone else has it. */
function begin(db: Database): boolean {
  try {
    db.run('BEGIN IMMEDIATE');
    return true;
  } catch (e) {
    if (isBusy(e)) return false;
    throw e;
  }
}

/** Run `task` while no other process (or task of this one) holds `file`. Never nest one file. */
export async function withLock<T>(file: string, o: LockWait, task: () => Promise<T>): Promise<T> {
  const db = await hold(file, o);
  if (!db) return task();
  try {
    return await task();
  } finally {
    try {
      rmSync(file, { force: true });
    } catch {
      // It stays, empty: the next holder uses it.
    }
    db.close();
  }
}
