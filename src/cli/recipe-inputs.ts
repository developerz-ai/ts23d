// The files a recipe is made from: what it imports from its own project (sibling modules, `_lib/`
// parts, the style bible), what lies beside it (tune.json, a reference mask) and its committed model
// outputs. `--watch` rebuilds on them; a build drops a helper's result when one changed under it.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { statOf } from './entries.ts';

const transpiler = new Bun.Transpiler({ loader: 'ts' });

/**
 * Relative imports of one file as absolute paths. One that is not there (removed, not written yet)
 * keeps every path it could come back at.
 */
function localImports(file: string): string[] {
  let src: string;
  try {
    src = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  let found: { path: string }[];
  try {
    found = transpiler.scanImports(src);
  } catch {
    return []; // a half-saved file: its child build reports the parse error
  }
  return found
    .filter((i) => i.path.startsWith('.'))
    .map((i) => resolve(dirname(file), i.path))
    .flatMap((p) => {
      const at = [p, `${p}.ts`, join(p, 'index.ts')];
      return at.find((c) => statOf(c)?.isFile()) ?? at;
    });
}

/** Every absolute file → the entries (absolute) whose import graph holds it. */
export function importGraph(entries: readonly string[]): Map<string, Set<string>> {
  const users = new Map<string, Set<string>>();
  for (const entry of entries.map((e) => resolve(e))) {
    const todo = [entry];
    const seen = new Set<string>();
    while (todo.length) {
      const f = todo.pop() ?? '';
      if (seen.has(f)) continue;
      seen.add(f);
      users.set(f, (users.get(f) ?? new Set()).add(entry));
      todo.push(...localImports(f));
    }
  }
  return users;
}

/** The recipe's committed model outputs: not imported, but every build reads them (ADR 014). */
export const neuralOf = (entry: string): string => join(dirname(resolve(entry)), 'neural');

/**
 * Whether an input of `entry` was written, added or removed at or after `since` (ms). Only a folder's
 * own time tells of a removed file; that of a folder in `written`, where this build itself writes,
 * says nothing. Not seen either: a file outside the recipe's folder which it reads by path instead
 * of importing it.
 */
export function changedSince(
  entry: string,
  since: number,
  written: readonly string[] = [],
): boolean {
  const beside = (dir: string, deep: boolean): string[] =>
    existsSync(dir)
      ? readdirSync(dir, { recursive: deep, encoding: 'utf8' }).map((f) => join(dir, f))
      : [];
  const folder = dirname(resolve(entry));
  const neural = neuralOf(entry);
  const files = [...importGraph([entry]).keys(), ...beside(folder, false)];
  const own = written.map((d) => resolve(d)).includes(folder);
  const any = [...(own ? [] : [folder]), neural, ...beside(neural, true)];
  const changed = (path: string, folders: boolean): boolean => {
    const s = statOf(path);
    // ctime too: a checkout or a move can bring an old mtime along.
    return !!s && (folders || s.isFile()) && Math.max(s.mtimeMs, s.ctimeMs) >= since;
  };
  return files.some((f) => changed(f, false)) || any.some((p) => changed(p, true));
}
