// Writing into --out. A file is written whole or not at all (a draft beside it, then a rename), so
// Ctrl-C, a full disk or a second run never leaves half a GLB for an engine's import watcher to
// read; the draft starts with a dot, which Godot and Unity ignore. A folder that cannot be made or
// a file that cannot be written says so by its path, instead of blaming the recipe.

import type { Stats } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, open, rename, rm, rmdir, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import type { Ts23dError } from '../core/index.ts';
import { usage } from './flags.ts';
import { asideOf, draftName } from './scratch.ts';

const refused = (path: string, e: unknown, left = ''): Ts23dError =>
  usage(
    `cannot write ${path}: ${e instanceof Error ? e.message : String(e)}${left}`,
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

/** What `link` says where a file system has no hard links (exFAT, some network drives). There no name
 *  can be given to a finished file without the risk of taking it from another, so nothing is. */
const NO_LINKS = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'];
type LinkFile = (from: string, to: string) => Promise<void>;
const codeOf = (e: unknown): string => String((e as { code?: unknown } | null)?.code);

/**
 * Make `path` with `content`, on the disk also after a power cut; EEXIST when a file is there. All is
 * written through the file's own handle, also the clean-up of a write that failed: by then the name
 * may lead to somebody else's file.
 */
async function create(path: string, content: Uint8Array | string): Promise<void> {
  const file = await open(path, 'wx');
  try {
    await file.writeFile(content);
    await file.sync();
  } catch (e) {
    await file.truncate(0).catch(() => {}); // `e` says what went wrong
    throw e;
  } finally {
    await file.close();
  }
}

/** A draft of `path` that nobody had before. */
async function newDraft(path: string, content: Uint8Array | string): Promise<string> {
  for (;;) {
    const draft = draftOf(path);
    try {
      await create(draft, content);
      return draft;
    } catch (e) {
      if (codeOf(e) === 'EEXIST') continue; // process ids repeat: another run's, dead or alive
      await rm(draft, { force: true }).catch(() => {}); // `e` says what went wrong
      throw e;
    }
  }
}

/**
 * Delete the file at `path` if it is `ours`. It is moved into a new folder beside it, judged once more
 * there, and that very file is deleted: one put in its place meanwhile is not touched. One that is not
 * ours after all goes back; when its name is taken by now, or links are not to be had, it stays in
 * the folder and the error names it. (A program that writes into the file it already holds open
 * cannot be kept out.)
 */
export async function removeIf(
  path: string,
  ours: (path: string) => Promise<boolean>,
  linkFile: LinkFile = link,
): Promise<void> {
  if (!(await ours(path))) return;
  const room = await mkdtemp(asideOf(path));
  const aside = join(room, basename(path));
  try {
    await rename(path, aside);
  } catch (e) {
    await rmdir(room);
    if (codeOf(e) === 'ENOENT') return; // another run removed it just now
    throw e;
  }
  if (!(await ours(aside)))
    await linkFile(aside, path).catch((e: unknown) => {
      throw usage(
        `${path} was changed while it was being removed, and cannot go back (${codeOf(e)}); it is kept as ${aside}`,
        'move it where you want it, then delete the folder',
      );
    });
  await rm(aside);
  await rmdir(room);
}

/**
 * Write a file that must not exist yet; false when it does. A link gives the finished draft its name
 * and refuses one that is taken. Without links the file is made under its name and filled there: a
 * reader may see it unfinished, and so it stays when the run is killed (a sheet's head tells its
 * length, so that is no sheet).
 */
export async function writeNew(
  path: string,
  content: Uint8Array | string,
  linkFile: LinkFile = link,
): Promise<boolean> {
  await outDir(dirname(path));
  let draft: string | undefined;
  let left = '';
  try {
    draft = await newDraft(path, content);
    try {
      await linkFile(draft, path);
    } catch (e) {
      if (!NO_LINKS.includes(codeOf(e))) throw e;
      left = '; an empty file may be left there';
      await create(path, content);
    }
    return true;
  } catch (e) {
    if (codeOf(e) === 'EEXIST') return false;
    throw refused(path, e, left);
  } finally {
    if (draft) await rm(draft, { force: true }).catch(() => {}); // one that cannot go is only litter
  }
}
