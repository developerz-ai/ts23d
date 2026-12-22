// Trim sheets kept between runs: $TS23D_HOME/sheets/<built-ins>-<project rows>/, the three PNGs.
// Painting and encoding the built-in rows is seconds, and they are the same for every asset of every
// project. A sheet is found again by what is on it: the built-in rows by the code that paints them
// (painting-code.ts, seed, size), each project row by its texels. So nothing about a project
// material is ever guessed: it is painted, then looked up. Only for sheets whose built-in part is
// the library's own (`hasShippedBuiltins`). No store when that code cannot be named. Every file is
// checked against its sha256; anything odd is a miss, and the sheet is painted. The folder is the
// user's: only what is known to be a kept sheet is ever removed from it.

import { lstat, mkdir, readdir, rename, rm, rmdir, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { SHEET_MAPS, type SheetMap } from '../export/index.ts';
import type { SheetRecipe } from '../material/index.ts';
import { paintingCode } from './painting-code.ts';
import { draftName } from './scratch.ts';
import { tierPaths } from './tier-paths.ts';

export type Pngs = Readonly<Record<SheetMap, Uint8Array>>;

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
const NOTE = 'sheet.json';
/** All an entry holds, and all that is ever removed. */
const FILES: readonly string[] = [NOTE, ...SHEET_MAPS.map((m) => `${m}.png`)];
const ENTRY = /^[0-9a-f]{32}-[0-9a-f]{32}$/;
const DRAFT = /^\.sheet\.\d+-\d+\.tmp$/;

const sha256 = (x: string | Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(x).digest('hex');
const short = (x: unknown): string => sha256(JSON.stringify(x)).slice(0, 32);

interface Note {
  readonly base: string;
  readonly sha256: Readonly<Record<SheetMap, string>>;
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
    mine + short([...rows].sort(([a], [b]) => (a < b ? -1 : 1)));

  const noteOf = async (name: string): Promise<Note | undefined> => {
    try {
      const note = (await Bun.file(join(dir, name, NOTE)).json()) as Partial<Note> | null;
      const named = SHEET_MAPS.every((m) => /^[0-9a-f]{64}$/.test(note?.sha256?.[m] ?? ''));
      return typeof note?.base === 'string' && named ? (note as Note) : undefined;
    } catch {
      return undefined; // not kept, or removed by another run just now
    }
  };
  const read = async (name: string): Promise<Pngs | undefined> => {
    const note = await noteOf(name);
    if (!note) return undefined;
    try {
      const [albedo, normal, orm] = await Promise.all(
        SHEET_MAPS.map(async (m) => {
          const bytes = await Bun.file(join(dir, name, `${m}.png`)).bytes();
          return sha256(bytes) === note.sha256[m] ? bytes : undefined;
        }),
      );
      if (!albedo || !normal || !orm) return undefined;
      const now = new Date();
      await utimes(join(dir, name), now, now); // used: the last to be removed
      return { albedo, normal, orm };
    } catch {
      return undefined;
    }
  };
  /** The sheets here, newest first. Any other name in the folder is somebody else's. */
  const kept = async (): Promise<{ name: string; at: number }[]> => {
    const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => ENTRY.test(n));
    const all = await Promise.all(
      names.map(async (name) => {
        const s = await lstat(join(dir, name)).catch(() => undefined);
        return s?.isDirectory() ? [{ name, at: s.mtimeMs }] : [];
      }),
    );
    return all.flat().sort((a, b) => b.at - a.at);
  };
  /** Remove the files this store writes, the note first, and the folder when that empties it. */
  const remove = async (name: string): Promise<void> => {
    if (!(await lstat(join(dir, name)).catch(() => undefined))?.isDirectory()) return; // a link's
    for (const f of FILES) await rm(join(dir, name, f), { force: true });
    await rmdir(join(dir, name)).catch(() => {}); // not there, or it holds what is not ours
  };
  /** Only what this store can tell it wrote: its names, holding its files and nothing else. */
  const ours = async (name: string): Promise<boolean> =>
    (await readdir(join(dir, name)).catch(() => ['?'])).every((f) => FILES.includes(f));
  const prune = async (): Promise<void> => {
    let bytes = 0;
    for (const { name } of await kept()) {
      if (!(await noteOf(name)) || !(await ours(name))) continue;
      for (const f of FILES)
        bytes += (await stat(join(dir, name, f)).catch(() => undefined))?.size ?? 0;
      if (bytes > capBytes) await remove(name);
    }
    for (const name of (await readdir(dir)).filter((n) => DRAFT.test(n))) {
      const s = await lstat(join(dir, name)).catch(() => undefined);
      if (s?.isDirectory() && Date.now() - s.mtimeMs > DAY_MS && (await ours(name)))
        await remove(name);
    }
  };

  return {
    async base() {
      for (const { name } of await kept())
        if (name.startsWith(mine)) {
          const note = await noteOf(name);
          if (note) return note.base;
        }
      return undefined;
    },
    find: (rows) => read(nameOf(rows)),
    async holds(rows, pngs) {
      const note = await noteOf(nameOf(rows));
      return !!note && SHEET_MAPS.every((m) => sha256(pngs[m]) === note.sha256[m]);
    },
    async near() {
      for (const { name } of await kept())
        if (name.startsWith(mine)) {
          const pngs = await read(name);
          if (pngs) return pngs;
        }
      return undefined;
    },
    async keep(pngs, base, rows) {
      const name = draftName('sheet');
      const draft = join(dir, name);
      const note: Note = {
        base,
        sha256: { albedo: sha256(pngs.albedo), normal: sha256(pngs.normal), orm: sha256(pngs.orm) },
      };
      try {
        await mkdir(dir, { recursive: true });
        await mkdir(draft);
        for (const m of SHEET_MAPS) await Bun.write(join(draft, `${m}.png`), pngs[m]);
        await Bun.write(join(draft, NOTE), JSON.stringify(note));
        // A damaged one would only be in the way: whoever asks for `keep` did not find it.
        await remove(nameOf(rows));
        await rename(draft, join(dir, nameOf(rows)));
        await prune();
      } catch (e) {
        await remove(name).catch(() => {}); // `e` says why
        if (await noteOf(nameOf(rows))) return; // another run kept the same sheet just now
        console.error(
          `note: the trim sheet could not be kept in ${dir}, so the next build paints it again: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    },
  };
}
