// Writing into --out. A file is written whole or not at all (a draft beside it, then a rename), so
// Ctrl-C, a full disk or a second run never leaves half a GLB for an engine's import watcher to
// read; the draft starts with a dot, which Godot and Unity ignore. A folder that cannot be made or
// a file that cannot be written says so by its path, instead of blaming the recipe.

import type { Stats } from 'node:fs';
import { link, lstat, mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import type { Ts23dError } from '../core/index.ts';
import { usage } from './flags.ts';
import { draftName } from './scratch.ts';

const refused = (path: string, e: unknown): Ts23dError =>
  usage(
    `cannot write ${path}: ${e instanceof Error ? e.message : String(e)}`,
    'make the folder writable (and check the free space: df -h), or write elsewhere: --out <dir>',
  );

const draftOf = (path: string): string => join(dirname(path), draftName(basename(path)));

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

/** One state of a file. A rename keeps it; a write, or another file in its place, does not. */
export const stampOf = (s: Stats): string => `${s.ino} ${s.mtimeMs} ${s.size}`;

/** Absolute path → the stamp of what this process put there last. */
const written = new Map<string, string>();

/** Whether `path`, now `stamp`, is as this process wrote it. */
export const wroteHere = (path: string, stamp: string): boolean =>
  written.get(resolve(path)) === stamp;

/**
 * Write files that belong together: every draft first, then the renames, in order. Until the first
 * rename nothing has changed, whatever fails: a full disk, a folder where a file should go.
 * `voucher` is the file among them that says the others are one whole set: the old one goes before
 * the first rename and the new one comes last, so a run stopped between them leaves a set without
 * it, never new files that an old voucher speaks for. Folders are made when missing.
 */
export async function writeTogether(
  files: readonly FileToWrite[],
  voucher?: string,
): Promise<void> {
  const made: { readonly draft: string; readonly path: string }[] = [];
  let aside: string | undefined;
  let changed = false;
  const stop = async (path: string, why: unknown): Promise<never> => {
    // Best effort: `why` is what went wrong, a draft that cannot go either says nothing new.
    if (aside && voucher && !changed) await rename(aside, voucher).catch(() => {});
    for (const draft of [aside, ...made.map((m) => m.draft)])
      if (draft) await rm(draft, { force: true }).catch(() => {});
    throw refused(path, why);
  };
  for (const [path, content] of files) {
    const draft = draftOf(path);
    made.push({ draft, path });
    await Bun.write(draft, content).catch((e: unknown) => stop(path, e));
    // A rename replaces a link, whatever it points at; only a real folder is in the way.
    const there = await lstat(path).catch((e: NodeJS.ErrnoException) =>
      e.code === 'ENOENT' ? undefined : stop(path, e),
    );
    if (there?.isDirectory()) await stop(path, 'a folder is in its place');
  }
  if (voucher) {
    made.sort((a, b) => Number(a.path === voucher) - Number(b.path === voucher));
    const away = draftOf(voucher);
    await rename(voucher, away).then(
      () => {
        aside = away;
      },
      (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? undefined : stop(voucher, e)),
    );
  }
  for (const { draft, path } of made) {
    try {
      written.set(resolve(path), stampOf(await stat(draft)));
      await rename(draft, path);
      changed = true;
    } catch (e) {
      await stop(path, e);
    }
  }
  if (aside) await rm(aside, { force: true }).catch(() => {}); // only litter
}

/** Write `path` whole; its folder is made when missing. */
export const writeWhole = (path: string, content: Uint8Array | string): Promise<void> =>
  writeTogether([[path, content]]);

/** What `link` says where a file system has no hard links (exFAT, some network drives). */
const NO_LINKS = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'];
type LinkFile = (from: string, to: string) => Promise<void>;

/** A draft of `path` that nobody had before, on the disk also after a power cut. */
async function newDraft(path: string, content: Uint8Array | string): Promise<string> {
  for (;;) {
    const draft = draftOf(path);
    const file = await open(draft, 'wx').catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'EEXIST') throw e;
    });
    if (!file) continue; // process ids repeat: that one is another run's, dead or alive
    try {
      await file.writeFile(content);
      await file.sync();
      return draft;
    } catch (e) {
      await rm(draft, { force: true }).catch(() => {}); // `e` says what went wrong
      throw e;
    } finally {
      await file.close();
    }
  }
}

/**
 * Give `draft` the name `path`, never in place of a file that is there (EEXIST): a link refuses that,
 * and without hard links the name is claimed first with an empty file of our own, which the draft
 * then takes the place of (a run killed between the two leaves the empty one). Where links work the
 * draft keeps its own name too.
 */
async function place(draft: string, path: string, linkFile: LinkFile): Promise<void> {
  try {
    await linkFile(draft, path); // unlike a rename, it never replaces a file that is there
  } catch (e) {
    if (!NO_LINKS.includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
    await (await open(path, 'wx')).close();
    await rename(draft, path).catch(async (why: unknown) => {
      await rm(path, { force: true }).catch(() => {}); // `why` says what went wrong
      throw why;
    });
  }
}

/**
 * Delete the file at `path` if it is `ours`. It is judged once more under a draft name (of `name`)
 * claimed for it, and that very file is deleted: one put in its place meanwhile is not touched, and
 * one that is not ours after all goes back, or stays under the draft name when its own was taken.
 * (A program that writes into the file it already holds open cannot be kept out.)
 */
export async function removeIf(
  path: string,
  ours: (path: string) => Promise<boolean>,
  name = basename(path),
  linkFile: LinkFile = link,
): Promise<void> {
  if (!(await ours(path))) return;
  const aside = await newDraft(join(dirname(path), name), '');
  try {
    await rename(path, aside); // over the empty file that claimed the name
  } catch (e) {
    await rm(aside, { force: true });
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; // another run removed it just now
    throw e;
  }
  if (!(await ours(aside))) await place(aside, path, linkFile);
  await rm(aside, { force: true });
}

/** Write a file that must not exist yet, whole; false when it does exist (`place`). */
export async function writeNew(
  path: string,
  content: Uint8Array | string,
  linkFile: LinkFile = link,
): Promise<boolean> {
  await outDir(dirname(path));
  let draft: string | undefined;
  try {
    draft = await newDraft(path, content);
    await place(draft, path, linkFile);
    return true;
  } catch (e) {
    if ((e as { code?: unknown }).code === 'EEXIST') return false;
    throw refused(path, e);
  } finally {
    if (draft) await rm(draft, { force: true }).catch(() => {}); // one that cannot go is only litter
  }
}
