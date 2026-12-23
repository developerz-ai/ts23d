// The names of what t3d puts beside the files that count: drafts about to be renamed, locks, the
// note of a paid request. They are made here and known again here, so a watch, a recipe's inputs and
// the clean-up mean exactly these, and no other name with a leading dot (which Godot and Unity
// do not import).

import { lstat, mkdtemp, readdir, rm, rmdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/**
 * Where to write the draft of `path`: under the same name in a new folder beside it, so on the same
 * drive, where this user alone can write. No clean-up of a draft goes by a name beside the target:
 * that could be somebody else's by then.
 */
export const newDraft = async (path: string): Promise<string> =>
  join(
    await mkdtemp(join(dirname(path), `.t3d-${basename(path)}.${process.pid}-`)),
    basename(path),
  );
const DRAFTS = /^\.t3d-(.+)\.(\d+)-\w{6}$/;

/** The one draft that is a folder, a model's outputs, is named by the start of its key. */
const OUTPUTS = /^[0-9a-f]{12}$/;

/** Remove a draft that was not renamed, and its folder: that stays when anything else is in it, and so
 *  does a folder in the place of a file. */
export async function dropDraft(draft: string): Promise<void> {
  try {
    await rm(draft, { recursive: OUTPUTS.test(basename(draft)), force: true });
    await rmdir(dirname(draft));
  } catch {
    // Only litter: the next run removes it (clearDrafts).
  }
}

/** The lock of a whole folder. */
export const FOLDER_LOCK = '.t3d.lock';
/** The lock of one paid request, and the note of who last sent it (neural-home.ts). */
export const requestLock = (key: string): string => `.t3d-${key.slice(0, 16)}.lock`;
export const requestNote = (key: string): string => `.t3d-${key.slice(0, 16)}-home.lock`;
const LOCK = /^\.t3d(-[0-9a-f]{16}(-home)?)?\.lock$/;

export const isScratch = (name: string): boolean => DRAFTS.test(name) || LOCK.test(name);

/**
 * The folder (mkdtemp ends its name) into which a file is moved to be deleted. No scratch, and no
 * clean-up may go by this name: after a crash, or when the file was changed at that very moment, what
 * is in it may be somebody's.
 */
export const asideOf = (path: string): string => `${path}.aside-`;
export const isAside = (name: string): boolean => /\.aside-\w{6}$/.test(name);

const isAlive = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch (e) {
    return (e as { code?: unknown }).code !== 'ESRCH';
  }
};

/**
 * Remove the drafts in `dir` whose process has ended, and that are at least `ageMs` old. Without an age
 * the caller holds the lock of `dir`; else a process of another machine may be at work there.
 */
export async function clearDrafts(dir: string, ageMs = 0): Promise<void> {
  for (const room of await readdir(dir).catch(() => [] as string[])) {
    const [, name, pid] = DRAFTS.exec(room) ?? [];
    if (!name || name === '.' || name === '..' || isAlive(Number(pid))) continue;
    const s = await lstat(join(dir, room)).catch(() => undefined);
    // (A folder's time has fractions of a millisecond: one made just now is not from the future.)
    if (s?.isDirectory() && Date.now() - Math.floor(s.mtimeMs) >= ageMs)
      await dropDraft(join(dir, room, name));
  }
}
