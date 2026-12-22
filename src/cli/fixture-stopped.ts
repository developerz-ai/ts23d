// Test fixture: a write that ends between two renames, as a killed process or a file that another
// program holds open leaves it.

import { expect, mock } from 'bun:test';
import * as fsp from 'node:fs/promises';

const real = { ...fsp };

async function withRename<T>(rename: typeof real.rename, task: () => Promise<T>): Promise<T> {
  await mock.module('node:fs/promises', () => ({ ...real, rename }));
  try {
    return await task();
  } finally {
    await mock.module('node:fs/promises', () => real);
  }
}

/** Run `task` up to and including the first rename onto a path that ends in `name`; what comes
 *  after it never happens. */
export async function stoppedAfter(name: string, task: () => Promise<unknown>): Promise<void> {
  const { promise: there, resolve } = Promise.withResolvers<'there'>();
  const rename: typeof real.rename = async (from, to) => {
    await real.rename(from, to);
    if (!String(to).endsWith(name)) return;
    resolve('there');
    await new Promise(() => {});
  };
  const end = await withRename(rename, () => Promise.race([there, task()]));
  expect(end, `a rename onto ${name}`).toBe('there');
}

/** Run `task` while every rename onto a path that ends in `name` fails with `error`. */
export const refusing = <T>(name: string, error: Error, task: () => Promise<T>): Promise<T> =>
  withRename(async (from, to) => {
    if (String(to).endsWith(name)) throw error;
    await real.rename(from, to);
  }, task);
