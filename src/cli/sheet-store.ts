// Trim sheets kept between runs: $TS23D_HOME/sheets/<built-ins>-<project rows>/, the three PNGs.
// Painting and encoding the built-in rows is seconds, and they are the same for every asset of every
// project. A sheet is found again by what is on it: the built-in rows by the code that paints them
// (painting-code.ts, seed, size), each project row by its texels. So nothing about a project
// material is ever guessed: it is painted, then looked up. Only for sheets whose built-in part is
// the library's own (`hasShippedBuiltins`). No store when that code cannot be named. Every file is checked against its sha256; anything odd is a miss, and the sheet is painted.

import { mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { SHEET_MAPS, type SheetMap } from '../export/index.ts';
import type { SheetRecipe } from '../material/index.ts';
import { paintingCode } from './painting-code.ts';
import { tierPaths } from './tier-paths.ts';

export type Pngs = Readonly<Record<SheetMap, Uint8Array>>;

export interface SheetStore {
  /** `baseTexels` of the built-in rows this library paints, when a sheet with them is kept. */
  base(): Promise<string | undefined>;
  /** The sheet whose project rows have exactly these texels (`rowTexels`). */
  find(rows: ReadonlyMap<string, string>): Promise<Pngs | undefined>;
  /** Any sheet with these built-in rows, whatever its project rows. */
  near(): Promise<Pngs | undefined>;
  keep(pngs: Pngs, base: string, rows: ReadonlyMap<string, string>): Promise<void>;
}

/** About forty 2048² sheets. */
const CAP_BYTES = 256 * 1024 * 1024;
const DAY_MS = 86_400_000;
const NOTE = 'sheet.json';

const sha256 = (x: string | Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(x).digest('hex');
const short = (x: unknown): string => sha256(JSON.stringify(x)).slice(0, 32);

interface Note {
  readonly base: string;
  readonly sha256: Readonly<Record<SheetMap, string>>;
}

let drafts = 0;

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
      return typeof note?.base === 'string' && note.sha256 ? (note as Note) : undefined;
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
  /** Newest first. */
  const kept = async (): Promise<{ name: string; at: number }[]> => {
    const names = await readdir(dir).catch(() => [] as string[]);
    const all = await Promise.all(
      names.map(async (name) => {
        const s = await stat(join(dir, name)).catch(() => undefined);
        return s ? [{ name, at: s.mtimeMs }] : [];
      }),
    );
    return all.flat().sort((a, b) => b.at - a.at);
  };
  const prune = async (): Promise<void> => {
    let bytes = 0;
    for (const { name, at } of await kept()) {
      const files = await readdir(join(dir, name)).catch(() => [] as string[]);
      for (const f of files)
        bytes += (await stat(join(dir, name, f)).catch(() => undefined))?.size ?? 0;
      const draft = name.startsWith('.');
      if (draft ? Date.now() - at > DAY_MS : bytes > capBytes)
        await rm(join(dir, name), { recursive: true, force: true });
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
    async near() {
      for (const { name } of await kept())
        if (name.startsWith(mine)) {
          const pngs = await read(name);
          if (pngs) return pngs;
        }
      return undefined;
    },
    async keep(pngs, base, rows) {
      const draft = join(dir, `.${process.pid}-${drafts++}`);
      const note: Note = {
        base,
        sha256: { albedo: sha256(pngs.albedo), normal: sha256(pngs.normal), orm: sha256(pngs.orm) },
      };
      try {
        await mkdir(draft, { recursive: true });
        for (const m of SHEET_MAPS) await Bun.write(join(draft, `${m}.png`), pngs[m]);
        await Bun.write(join(draft, NOTE), JSON.stringify(note));
        const at = join(dir, nameOf(rows));
        // A damaged one would only be in the way: whoever asks for `keep` did not find it.
        await rm(at, { recursive: true, force: true });
        await rename(draft, at);
        await prune();
      } catch (e) {
        await rm(draft, { recursive: true, force: true }).catch(() => {}); // `e` says why
        if (await noteOf(nameOf(rows))) return; // another run kept the same sheet just now
        console.error(
          `note: the trim sheet could not be kept in ${dir}, so the next build paints it again: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    },
  };
}
