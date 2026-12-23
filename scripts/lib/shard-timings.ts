// Bun splits the test files over shards by a list of how long each took, and a run that updates the list
// leaves only its own files in it. The next shard on the same checkout would then split another list: some
// files would run in neither part, and both would be green. So a shard gives the list back as it was and
// puts its own times beside it, where CI picks them up.

import { rm } from 'node:fs/promises';
import { join } from 'node:path';

/** Where the test run keeps its list, and where shard 1 of n leaves its own. */
const LIST = 'test-timings.json';
const ownList = (shard: string): string => `timings-${shard.split('/')[0]}.json`;

/** Runs `run`, one shard of the tests, and leaves the shared list in `dir` as it was. */
export async function keepingTimings<T>(
  shard: string,
  run: () => Promise<T>,
  dir = '.ts23d',
): Promise<T> {
  const list = join(dir, LIST);
  const read = async (): Promise<string | undefined> =>
    (await Bun.file(list).exists()) ? Bun.file(list).text() : undefined;
  const before = await read();
  try {
    return await run();
  } finally {
    const after = await read();
    if (after !== undefined && after !== before) await Bun.write(join(dir, ownList(shard)), after);
    if (before === undefined) await rm(list, { force: true });
    else await Bun.write(list, before);
  }
}
