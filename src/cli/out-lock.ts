// One writer at a time for the files every run into one --out shares: index.json and the shared trim
// sheet with its owners. Two `t3d build` into one folder each read, extend and rewrite them; without
// this the second write drops what the first added (an asset missing from the index, a material row
// painted over).

import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { withLock } from './file-lock.ts';
import { usage } from './flags.ts';

const GIVE_UP_MS = 300_000;

const realOf = (out: string): string => {
  try {
    return realpathSync(out);
  } catch {
    return resolve(out); // not made yet
  }
};

/** Folders already said to be without a lock: once a run is enough. */
const unlocked = new Set<string>();

/** Run `task` while no other process holds `out`. Never nest two for one `out`. */
export const withOutLock = <T>(out: string, task: () => Promise<T>): Promise<T> =>
  withLock(
    realOf(out),
    {
      giveUpMs: GIVE_UP_MS,
      gaveUp: () =>
        usage(
          `another t3d run has held ${out} for ${GIVE_UP_MS / 60_000} minutes`,
          'end it (t3d queue status shows who runs), or write elsewhere: --out <dir>',
        ),
      // One build alone is the usual case, and it needs no lock.
      noLock: (why) => {
        if (unlocked.has(out)) return;
        unlocked.add(out);
        console.error(
          `note: no lock on ${out} (${why}): do not build into it twice at once, or set TS23D_HOME to a folder you can write`,
        );
      },
    },
    task,
  );
