// Which recipe files an argument names. A directory means its entries: `<dir>/<n>/<n>.ts` and
// `<dir>/<n>.ts` (not `_*`, hidden files, `*.test.ts`, `style.ts`, `index.ts`).

import { existsSync, readdirSync, type Stats, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { Ts23dError } from '../core/index.ts';
import { closest, miss } from './suggest.ts';

const SKIP = /(^[._]|\.test\.ts$|\.d\.ts$|^style\.ts$|^index\.ts$)/;

/** What is at `p`; undefined when nothing is, or a link that points nowhere, or `p` lies in a file. */
export function statOf(p: string): Stats | undefined {
  try {
    return statSync(p); // one look: between two, a branch switch can take it away
  } catch (e) {
    if (['ENOENT', 'ENOTDIR'].includes(String((e as { code?: unknown }).code))) return undefined;
    throw e;
  }
}

/** False for an editor's lock file too (`.#wolf.ts`, a link to nowhere). */
export const isDir = (p: string): boolean => statOf(p)?.isDirectory() === true;

/** Recipe entry files under `dir`, sorted. */
export function recipeEntries(dir: string): string[] {
  if (!isDir(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.test(name)) continue;
    const p = join(dir, name);
    if (isDir(p)) {
      const entry = join(p, `${name}.ts`);
      if (existsSync(entry)) out.push(entry);
    } else if (name.endsWith('.ts') && existsSync(p)) out.push(p);
  }
  return out;
}

/** Files and directories → recipe entry files (a directory expands to its entries). */
export function entriesOf(paths: readonly string[]): string[] {
  return paths.flatMap((p) => (isDir(p) ? recipeEntries(p) : [p]));
}

/** Each directory argument holding no recipe entry: building it would build nothing (D560). */
export function emptyRecipeDirs(paths: readonly string[]): { dir: string; error: Ts23dError }[] {
  return paths
    .filter((p) => isDir(p) && recipeEntries(p).length === 0)
    .map((dir) => ({
      dir,
      error: new Ts23dError('T3D_RECIPE_NOT_FOUND', {
        cause: `directory '${dir}' holds no recipe: no <dir>/<name>/<name>.ts or <dir>/<name>.ts entry`,
        fix: `make one there: t3d new <name> --dir ${dir}, or point at the folder that holds them (each is <folder>/<name>/<name>.ts)`,
      }),
    }));
}

/** `example`, a recipe or folder of this repository, or its like in the project at hand; undefined
 *  when that has no recipe yet. */
export function likeHere(example: string): string | undefined {
  if (existsSync(example)) return example;
  const dir = ['recipes', 'assets', 'ts23d'].find((d) => recipeEntries(d).length > 0);
  return dir && (example.endsWith('.ts') ? recipeEntries(dir)[0] : dir);
}

/** A path as the user would type it: relative under the working directory, else absolute. */
export function shown(abs: string): string {
  const rel = relative(process.cwd(), abs);
  return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : abs;
}

/** The recipe a mistyped path most likely means: near it, or in this project's recipe folders. */
export function nearestRecipe(file: string): string | undefined {
  const folder = dirname(resolve(file));
  const name = (p: string): string => basename(p).replace(/\.ts$/, '');
  const entries = [folder, dirname(folder), 'recipes', 'assets'].flatMap((d) => {
    try {
      return recipeEntries(d);
    } catch {
      return []; // a folder this user cannot read: only a hint is lost, the error stands
    }
  });
  const wanted = name(file);
  const best = closest(wanted, entries.map(name));
  // Half the name wrong is another name, not a typo.
  const near = Math.max(2, wanted.length / 2);
  if (best === '' || miss(wanted, best) > near || wanted.length <= 2) return undefined;
  const found = entries.find((e) => name(e) === best);
  return found && shown(found);
}
