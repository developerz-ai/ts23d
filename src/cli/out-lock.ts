// One writer at a time for what runs into one --out write: index.json, the shared trim sheet with
// its owners, and the files of an asset, which belong together. Two `t3d build` into one folder each
// read, extend and rewrite the first two; without this the second write drops what the first added
// (an asset missing from the index, a material row painted over), and two builds of one asset leave
// the meshes of one beside the manifest of the other. The lock is in the folder itself, the one
// place all its writers share whatever their home, temp folder or spelling of the path. Whoever gets
// it removes the drafts that a killed run left there.

import { accessSync, constants } from 'node:fs';
import { join } from 'node:path';
import { withLock } from './file-lock.ts';
import { usage } from './flags.ts';
import { clearDrafts, FOLDER_LOCK } from './scratch.ts';
import { type FileToWrite, outDir, writeTogether } from './write-file.ts';

const GIVE_UP_MS = 300_000;
/** Folders already said to be without a lock: once a run is enough. */
const unlocked = new Set<string>();

const canWrite = (dir: string): boolean => {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

/** Run `task` while no other process holds `out` (made when missing). Never nest two for one. */
export async function withOutLock<T>(out: string, task: () => Promise<T>): Promise<T> {
  const file = join(await outDir(out), FOLDER_LOCK);
  return withLock(
    file,
    {
      giveUpMs: GIVE_UP_MS,
      gaveUp: () =>
        usage(
          `another t3d run has held ${out} for ${GIVE_UP_MS / 60_000} minutes`,
          'end it (t3d queue status shows who runs), or write elsewhere: --out <dir>',
        ),
      noLock: (why) => {
        if (!canWrite(out))
          throw usage(
            `cannot write into ${out}: ${why}`,
            'make the folder writable, or write elsewhere: --out <dir>',
          );
        // A drive without file locks: one build alone, the usual case, is safe there.
        if (!unlocked.has(out))
          console.error(
            `note: ${out} can hold no lock (${why}): do not build into it twice at once`,
          );
        unlocked.add(out);
      },
    },
    async () => {
      await clearDrafts(out);
      return task();
    },
  );
}

/** Write files into `out`, or into an asset's own folder, while no build is at work there. */
export const writeInto = (out: string, files: readonly FileToWrite[]): Promise<void> =>
  withOutLock(out, () => writeTogether(files));
