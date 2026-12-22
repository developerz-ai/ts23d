// The locks of one recipe's committed neural cache, in the folder they guard: every t3d that writes
// there meets them, whatever its home, temp folder or spelling of the path. One covers the folder
// (the cap, the recovery of an unfinished key and the rename are one step), one each paid request
// (it is looked up, bought and saved by one run at a time). Without a lock nothing is written or
// bought.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Ts23dError } from '../core/index.ts';
import { withLock } from './file-lock.ts';
import { clearDrafts, FOLDER_LOCK, requestLock } from './scratch.ts';

/** Longer than any adapter's own job timeout. */
const PAID_GIVE_UP_MS = 2 * 3_600_000;

export const failed = (cause: string, fix: string): Ts23dError =>
  new Ts23dError('T3D_NEURAL_FAILED', { cause, fix });

async function locked<T>(
  dir: string,
  name: string,
  o: { readonly giveUpMs: number; readonly gaveUp: () => Error; readonly waiting?: () => void },
  task: () => Promise<T>,
): Promise<T> {
  const noLock = (why: string): never => {
    throw failed(
      `${dir} cannot be locked, so two runs could write or buy the same output: ${why}`,
      'make the folder writable, or work in a copy on a drive that has file locks',
    );
  };
  await mkdir(dir, { recursive: true }).catch((e: Error) => noLock(e.message));
  return withLock(join(dir, name), { ...o, noLock }, task);
}

/** Run `task` while no other t3d writes into `dir`, a recipe's `neural/`. */
export const withCacheLock = <T>(dir: string, task: () => Promise<T>): Promise<T> =>
  locked(
    dir,
    FOLDER_LOCK,
    {
      giveUpMs: 300_000,
      gaveUp: () => failed(`${dir} has been written by another t3d for 5 minutes`, 'end it'),
    },
    async () => {
      await clearDrafts(dir);
      return task();
    },
  );

/** Run `task` while no other t3d buys the request `key` for `dir`. */
export const withPurchaseLock = <T>(
  dir: string,
  key: string,
  what: string,
  task: () => Promise<T>,
): Promise<T> =>
  locked(
    dir,
    requestLock(key),
    {
      giveUpMs: PAID_GIVE_UP_MS,
      gaveUp: () =>
        failed(
          `${what}: another t3d has been filling this request for ${PAID_GIVE_UP_MS / 3_600_000} hours`,
          'end that process, then run again: a task it paid for is resumed, not bought again',
        ),
      waiting: () => console.error(`~ ${what}: another t3d is filling this request; waiting`),
    },
    task,
  );
