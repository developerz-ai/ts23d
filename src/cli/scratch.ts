// The names of what t3d puts beside the files that count: drafts about to be renamed, locks, the
// note of a paid request. They are made here and known again here, so a watch, a recipe's inputs and
// the clean-up mean exactly these, and no other name with a leading dot (which Godot and Unity
// do not import).

import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

let drafts = 0;
/** A name of its own for a draft of `name`. */
export const draftName = (name: string): string => `.t3d-${name}.${process.pid}-${drafts++}.tmp`;
const DRAFT = /^\.t3d-.+\.(\d+)-\d+\.tmp$/;

/** The lock of a whole folder. */
export const FOLDER_LOCK = '.t3d.lock';
/** The lock of one paid request, and the note of who last sent it (neural-home.ts). */
export const requestLock = (key: string): string => `.t3d-${key.slice(0, 16)}.lock`;
export const requestNote = (key: string): string => `.t3d-${key.slice(0, 16)}-home.lock`;
const LOCK = /^\.t3d(-[0-9a-f]{16}(-home)?)?\.lock$/;

export const isScratch = (name: string): boolean => DRAFT.test(name) || LOCK.test(name);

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

/** Remove the drafts in `dir` that a killed process left. Its holder's lock is on the folder. */
export async function clearDrafts(dir: string): Promise<void> {
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const pid = DRAFT.exec(name)?.[1];
    if (pid && !isAlive(Number(pid)))
      await rm(join(dir, name), { recursive: true, force: true }).catch(() => {}); // only litter
  }
}
