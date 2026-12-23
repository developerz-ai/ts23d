// Trim sheets kept between runs: one file each, $TS23D_HOME/sheets/<built-ins>-<project rows>.sheet.
// Painting and encoding the built-in rows is seconds, and they are the same for every asset of every
// project. A sheet is found again by what is on it: the built-in rows by the code that paints them
// (painting-code.ts, seed, size), each project row by its texels. So nothing about a project
// material is ever guessed: it is painted, then looked up. Only for sheets whose built-in part is
// the library's own (`hasShippedBuiltins`). No store when that code cannot be named. Every map is
// checked against its sha256; anything odd is a miss, and the sheet is painted. The folder is the
// user's: a file is removed only when it opens with this store's mark, and a finished one only when
// it is, byte for byte, what was written. What is damaged or edited stays, and so does its name.

import { lstat, readdir, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { SHEET_MAPS } from '../export/index.ts';
import type { SheetRecipe } from '../material/index.ts';
import { paintingCode } from './painting-code.ts';
import { isAside } from './scratch.ts';
import {
  HEAD_BYTES,
  type Head,
  headIn,
  type Pngs,
  pack,
  SHEET_FILE,
  sha256,
  unpack,
} from './sheet-file.ts';
import { tierPaths } from './tier-paths.ts';
import { removeIf, writeNew } from './write-file.ts';

export interface SheetStore {
  /** `baseTexels` of the built-in rows this library paints, when a sheet with them is kept. */
  base(): Promise<string | undefined>;
  /** The sheet whose project rows have exactly these texels (`rowTexels`). */
  find(rows: ReadonlyMap<string, string>): Promise<Pngs | undefined>;
  /** Whether `pngs` are, byte for byte, the kept sheet with exactly these project rows. */
  holds(rows: ReadonlyMap<string, string>, pngs: Pngs): Promise<boolean>;
  /** Any sheet with these built-in rows, whatever its project rows. */
  near(): Promise<Pngs | undefined>;
  keep(pngs: Pngs, base: string, rows: ReadonlyMap<string, string>): Promise<void>;
}

/** About forty 2048² sheets. */
const CAP_BYTES = 256 * 1024 * 1024;
const DAY_MS = 86_400_000;
/** What `writeNew` drafts one as (scratch.ts). */
const DRAFT = /^\.t3d-([0-9a-f]{32}-[0-9a-f]{32}\.sheet)\.\d+-\d+\.tmp$/;
const short = (x: unknown): string => sha256(JSON.stringify(x)).slice(0, 32);
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** How long the file of a head is, as the head says. */
const lengthOf = (found: NonNullable<ReturnType<typeof headIn>>): number =>
  found.head.bytes.reduce((sum, n) => sum + n, found.at);

/** The first `most` bytes of a file; none when there is no file to read. A link is somebody else's. */
async function bytesOf(path: string, most: number): Promise<Uint8Array> {
  try {
    return (await lstat(path)).isFile()
      ? await Bun.file(path).slice(0, most).bytes()
      : new Uint8Array();
  } catch {
    return new Uint8Array(); // not kept, or removed by another run just now
  }
}

export async function sheetStore(
  recipe: Pick<SheetRecipe, 'seed' | 'size'>,
  dir: string = join(tierPaths(process.env).home, 'sheets'),
  code: Promise<string | undefined> = paintingCode(),
  capBytes: number = CAP_BYTES,
): Promise<SheetStore | undefined> {
  const painter = await code;
  if (!painter) return undefined;
  const mine = `${short([1, painter, recipe.seed, recipe.size ?? 4096])}-`;
  const nameOf = (rows: ReadonlyMap<string, string>): string =>
    `${mine}${short([...rows].sort(([a], [b]) => (a < b ? -1 : 1)))}.sheet`;

  const headOf = async (path: string): Promise<ReturnType<typeof headIn>> =>
    headIn(await bytesOf(path, HEAD_BYTES));
  const noteOf = async (name: string): Promise<Head | undefined> => {
    const head = (await headOf(join(dir, name)))?.head;
    return head?.name === name ? head : undefined;
  };
  /** The head says how long the file is, so one of another length, or too long for a sheet, is
   *  told before it is read. */
  const wholeAt = async (path: string, name: string): Promise<Pngs | undefined> => {
    const found = await headOf(path);
    if (!found) return undefined;
    const size = lengthOf(found);
    if (size > CAP_BYTES || size !== Bun.file(path).size) return undefined;
    return unpack(await bytesOf(path, size), name);
  };
  const whole = (name: string): Promise<Pngs | undefined> => wholeAt(join(dir, name), name);
  const read = async (name: string): Promise<Pngs | undefined> => {
    const pngs = await whole(name);
    const now = new Date();
    if (pngs) await utimes(join(dir, name), now, now).catch(() => {}); // used: the last to be removed
    return pngs;
  };
  /** The files here with such a name, newest first. A link or a folder is somebody else's. */
  const files = async (names: RegExp): Promise<{ name: string; at: number; size: number }[]> => {
    const all = await Promise.all(
      (await readdir(dir).catch(() => [] as string[]))
        .filter((n) => names.test(n))
        .map(async (name) => {
          const s = await lstat(join(dir, name)).catch(() => undefined);
          return s?.isFile() ? [{ name, at: s.mtimeMs, size: s.size }] : [];
        }),
    );
    return all.flat().sort((a, b) => b.at - a.at);
  };
  const prune = async (): Promise<void> => {
    let bytes = 0;
    for (const { name, size } of await files(SHEET_FILE)) {
      // One that was cut or grew is no sheet: it is not removed, and takes no room from those that are.
      const found = await headOf(join(dir, name));
      if (found?.head.name !== name || lengthOf(found) !== size) continue;
      bytes += size;
      if (bytes > capBytes)
        await removeIf(join(dir, name), async (path) => !!(await wholeAt(path, name)));
    }
    // Of a killed run: cut short, so its mark is all there is to know it by.
    for (const { name, at } of await files(DRAFT)) {
      const of = DRAFT.exec(name)?.[1];
      if (of && Date.now() - at > DAY_MS)
        await removeIf(join(dir, name), async (path) => (await headOf(path))?.head.name === of);
    }
  };
  /** Folders of a stopped run with a file it was about to delete. That run may have been stopped
   *  because the file was somebody's after all, so they are named and never deleted. */
  const leftAside = async (): Promise<string[]> => {
    const all = (await readdir(dir)).filter(isAside).map(async (name) => {
      const s = await lstat(join(dir, name)).catch(() => undefined);
      return s && Date.now() - s.mtimeMs > DAY_MS ? [join(dir, name)] : [];
    });
    return (await Promise.all(all)).flat();
  };

  return {
    async base() {
      for (const { name } of await files(SHEET_FILE))
        if (name.startsWith(mine)) {
          const note = await noteOf(name);
          if (note) return note.base;
        }
      return undefined;
    },
    find: (rows) => read(nameOf(rows)),
    async holds(rows, pngs) {
      const note = await noteOf(nameOf(rows));
      return !!note && SHEET_MAPS.every((m, i) => sha256(pngs[m]) === note.sha256[i]);
    },
    async near() {
      for (const { name } of await files(SHEET_FILE))
        if (name.startsWith(mine)) {
          const pngs = await read(name);
          if (pngs) return pngs;
        }
      return undefined;
    },
    async keep(pngs, base, rows) {
      const name = nameOf(rows);
      const path = join(dir, name);
      const kept = await writeNew(path, pack(name, base, pngs)).catch(messageOf);
      if (kept === true) {
        const failed = await prune().catch(messageOf);
        if (failed) console.error(`note: old trim sheets could not be removed: ${failed}`);
        for (const room of await leftAside().catch(() => []))
          console.error(
            `note: ${room} is what a stopped run was about to delete, and may hold a change of yours. fix: look at the file in it, then delete the folder`,
          );
        return;
      }
      if (await whole(name)) return; // another run kept the same sheet just now
      const why = kept || `${path} is damaged or was changed, and is left as it is. fix: delete it`;
      console.error(
        `note: the trim sheet could not be kept, so the next build paints it again: ${why}`,
      );
    },
  };
}
