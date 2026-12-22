// One holder at a time for something two t3d processes must not do at once, by name (a path). The
// lock is SQLite's own on an empty file in the temp folder: the kernel drops it when its owner dies,
// so there is no stale lock to detect, and nothing is left where the user works.

import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RETRY_MS = 40;

const lockFile = (name: string): string => {
  const dir = join(tmpdir(), `t3d-lock-${process.getuid?.() ?? 'user'}`);
  mkdirSync(dir, { recursive: true });
  return join(dir, `${Bun.hash(name).toString(16)}.lock`);
};

const isBusy = (e: unknown): boolean =>
  String((e as { code?: unknown } | null)?.code ?? '').startsWith('SQLITE_BUSY');

export interface LockWait {
  /** Give up after this long, with this error. */
  readonly giveUpMs: number;
  readonly gaveUp: () => Error;
  /** Called once, when someone else holds it. */
  readonly waiting?: () => void;
}

/** Run `task` while no other process (or task of this one) holds `name`. Never nest one name. */
export async function withLock<T>(name: string, o: LockWait, task: () => Promise<T>): Promise<T> {
  const { Database } = await import('bun:sqlite');
  const db = new Database(lockFile(name), { create: true });
  try {
    db.run('PRAGMA busy_timeout = 0');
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
