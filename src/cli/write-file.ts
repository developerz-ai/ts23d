// Writing into --out. A file is written whole or not at all (a draft beside it, then a rename), so
// Ctrl-C, a full disk or a second run never leaves half a GLB for an engine's import watcher to
// read; the draft starts with a dot, which Godot and Unity ignore. A folder that cannot be made or
// a file that cannot be written says so by its path, instead of blaming the recipe.

import { mkdir, rename, rm } from 'node:fs/promises';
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

/** Write `path` whole; its folder is made when missing. */
export async function writeWhole(path: string, content: Uint8Array | string): Promise<void> {
  const draft = join(dirname(path), `.${basename(path)}.${process.pid}-${drafts++}.tmp`);
  try {
    await Bun.write(draft, content);
    await rename(draft, path);
  } catch (e) {
    await rm(draft, { force: true });
    throw refused(path, e);
  }
}
