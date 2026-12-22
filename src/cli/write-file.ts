// Writing into --out. A file is written whole or not at all (a draft beside it, then a rename), so
// Ctrl-C, a full disk or a second run never leaves half a GLB for an engine's import watcher to
// read; the draft starts with a dot, which Godot and Unity ignore. A folder that cannot be made or
// a file that cannot be written says so by its path, instead of blaming the recipe.

import { constants, copyFile, link, mkdir, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Ts23dError } from '../core/index.ts';
import { isDir } from './entries.ts';
import { usage } from './flags.ts';

const refused = (path: string, e: unknown): Ts23dError =>
  usage(
    `cannot write ${path}: ${e instanceof Error ? e.message : String(e)}`,
    'make the folder writable (and check the free space: df -h), or write elsewhere: --out <dir>',
  );

let drafts = 0;
const draftOf = (path: string): string =>
  join(dirname(path), `.${basename(path)}.${process.pid}-${drafts++}.tmp`);

/** `<root>/<parts…>` as a folder that exists. */
export async function outDir(...parts: readonly string[]): Promise<string> {
  const dir = join(...parts);
  try {
    await mkdir(dir, { recursive: true });
  } catch (e) {
    throw refused(dir, e);
  }
  return dir;
}

export type FileToWrite = readonly [path: string, content: Uint8Array | string];

/**
 * Write files that belong together: every draft first, then the renames, in order. Until the first
 * rename nothing has changed, whatever fails: a full disk, a folder where a file should go. Put the
 * file that vouches for the others last. Folders are made when missing.
 */
export async function writeTogether(files: readonly FileToWrite[]): Promise<void> {
  const made: { readonly draft: string; readonly path: string }[] = [];
  const stop = async (path: string, why: unknown): Promise<never> => {
    // Best effort: `why` is what went wrong, a draft that cannot go either says nothing new.
    for (const { draft } of made) await rm(draft, { force: true }).catch(() => {});
    throw refused(path, why);
  };
  for (const [path, content] of files) {
    const draft = draftOf(path);
    made.push({ draft, path });
    await Bun.write(draft, content).catch((e: unknown) => stop(path, e));
  }
  const taken = made.find(({ path }) => isDir(path));
  if (taken) await stop(taken.path, 'a folder is in its place');
  for (const { draft, path } of made)
    await rename(draft, path).catch((e: unknown) => stop(path, e));
}

/** Write `path` whole; its folder is made when missing. */
export const writeWhole = (path: string, content: Uint8Array | string): Promise<void> =>
  writeTogether([[path, content]]);

/** What `link` says where a file system has no hard links (exFAT, some network drives). */
const NO_LINKS = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'];

/** Write a file that must not exist yet, whole or not at all; false when it does exist. */
export async function writeNew(path: string, content: string): Promise<boolean> {
  await outDir(dirname(path));
  const draft = draftOf(path);
  try {
    await Bun.write(draft, content);
    // Unlike a rename, neither replaces a file that is there.
    await link(draft, path).catch((e: NodeJS.ErrnoException) => {
      if (!NO_LINKS.includes(e.code ?? '')) throw e;
      return copyFile(draft, path, constants.COPYFILE_EXCL);
    });
    return true;
  } catch (e) {
    if ((e as { code?: unknown }).code === 'EEXIST') return false;
    throw refused(path, e);
  } finally {
    await rm(draft, { force: true }).catch(() => {}); // a draft that cannot go is only litter
  }
}
