// The files a recipe is made from: what it imports from its own project (sibling modules, `_lib/`
// parts, the style bible), what lies beside it (tune.json, a reference mask) and its committed model
// outputs. `--watch` rebuilds on them; a build drops a helper's result when one changed under it.

import { readdirSync, readFileSync, type Stats } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { isDir, statOf } from './entries.ts';
import { stampOf, wroteHere } from './write-file.ts';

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

interface State {
  /** '' where nothing is. */
  readonly stamp: string;
  /** Beside the stamp: a checkout or a move can bring an old mtime along. */
  readonly ctimeMs: number;
}
const stateOf = (s: Stats | undefined): State =>
  s?.isFile() ? { stamp: stampOf(s), ctimeMs: s.ctimeMs } : { stamp: '', ctimeMs: 0 };

/** Absolute path → its state, of everything one recipe is made from. */
export type Inputs = ReadonlyMap<string, State>;

/**
 * What each of `entries` (absolute in the result) is made from as it is now. Not seen: a file which
 * the recipe reads by path, instead of importing it, from anywhere but its own folder or `neural/`.
 */
export function inputsOf(entries: readonly string[]): Map<string, Inputs> {
  // A name with a leading dot is a draft, a lock or an editor's: never an input.
  const beside = (dir: string, deep: boolean): string[] =>
    isDir(dir)
      ? readdirSync(dir, { recursive: deep, encoding: 'utf8' })
          .filter((f) => !f.split(sep).some((n) => n.startsWith('.')))
          .map((f) => join(dir, f))
      : [];
  const own = entries.map((e) => {
    const files = [...beside(dirname(resolve(e)), false), ...beside(neuralOf(e), true)];
    const states = files.map((f) => [f, stateOf(statOf(f))] as const);
    return [resolve(e), new Map(states.filter(([, s]) => s.stamp))] as const;
  });
  const all = new Map(own);
  for (const [file, users] of importGraph(entries)) {
    const state = stateOf(statOf(file));
    for (const user of users) all.get(user)?.set(file, state);
  }
  return all;
}

/** Whether an input was written, added or removed between two looks. What this process wrote itself
 *  (an --out in the recipe's folder) is no input. */
export function inputsDiffer(before: Inputs, after: Inputs): boolean {
  if ([...before.keys()].some((f) => !after.has(f))) return true;
  return [...after].some(([f, { stamp, ctimeMs }]) => {
    const was = before.get(f);
    return (was?.stamp !== stamp || was.ctimeMs !== ctimeMs) && !wroteHere(f, stamp);
  });
}
