// Writing into --out. A file is written whole or not at all (a draft beside it, then a rename), so
// Ctrl-C, a full disk or a second run never leaves half a GLB for an engine's import watcher to
// read; the draft starts with a dot, which Godot and Unity ignore. A folder that cannot be made or
// a file that cannot be written says so by its path, instead of blaming the recipe.

import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Ts23dError } from '../core/index.ts';
import { usage } from './flags.ts';

const refused = (path: string, e: unknown): Ts23dError =>
  usage(
    `cannot write ${path}: ${e instanceof Error ? e.message : String(e)}`,
    'make the folder writable (and check the free space: df -h), or write elsewhere: --out <dir>',
  );

let drafts = 0;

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
 * Write files that belong together: every draft first, then the renames, in order. A run stopped
 * before the first rename has changed nothing. Folders are made when missing.
 */
export async function writeTogether(files: readonly FileToWrite[]): Promise<void> {
  const made: { readonly draft: string; readonly path: string }[] = [];
  let at = '';
  try {
    for (const [path, content] of files) {
      at = path;
      const draft = join(dirname(path), `.${basename(path)}.${process.pid}-${drafts++}.tmp`);
      made.push({ draft, path });
      await Bun.write(draft, content);
    }
    for (const { draft, path } of made) {
      at = path;
      await rename(draft, path);
    }
  } catch (e) {
    // Best effort: `e` is what went wrong, a draft that cannot go either says nothing new.
    for (const { draft } of made) await rm(draft, { force: true }).catch(() => {});
    throw refused(at, e);
  }
}

/** Write `path` whole; its folder is made when missing. */
export const writeWhole = (path: string, content: Uint8Array | string): Promise<void> =>
  writeTogether([[path, content]]);

/** Write a file that must not exist yet; false, and nothing touched, when it does. */
export async function writeNew(path: string, content: string): Promise<boolean> {
  await outDir(dirname(path));
  try {
    await writeFile(path, content, { flag: 'wx' });
    return true;
  } catch (e) {
    if ((e as { code?: unknown }).code === 'EEXIST') return false;
    throw refused(path, e);
  }
}
