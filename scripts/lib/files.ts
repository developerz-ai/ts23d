// File discovery shared by the guards: every tracked-looking .ts file under the given roots.

import { Glob } from 'bun';

export async function tsFiles(root: string, cwd = process.cwd()): Promise<string[]> {
  const out: string[] = [];
  for await (const f of new Glob(`${root}/**/*.ts`).scan({ cwd, dot: false })) {
    if (!f.includes('node_modules') && !f.includes('/dist/')) out.push(f);
  }
  return out.sort();
}

/**
 * The asset folders: recipes/<name>/<name>.ts is the entry; any other .ts inside that folder (outside
 * out/) is one of its modules, so a big asset splits into head.ts, wings.ts… Folders starting with
 * `_` hold shared helpers, not assets. `stray` lists every other .ts under recipes/; the recipes
 * gate rejects them.
 */
export async function recipeFolders(
  cwd = process.cwd(),
): Promise<{ folders: { dir: string; file: string }[]; stray: string[] }> {
  const folders: { dir: string; file: string }[] = [];
  const others: string[] = [];
  for (const f of await tsFiles('recipes', cwd)) {
    const [, dir, name, ...rest] = f.split('/');
    // recipes/sets.ts declares the asset sets (style + members), not an asset.
    if (dir?.startsWith('_') || f === 'recipes/sets.ts') continue;
    if (rest.length === 0 && dir && name === `${dir}.ts`)
      folders.push({ dir: `recipes/${dir}`, file: f });
    else if (!f.endsWith('.test.ts')) others.push(f);
  }
  const isModule = (f: string): boolean => {
    const [, dir, sub] = f.split('/');
    return sub !== 'out' && folders.some((d) => d.dir === `recipes/${dir}`);
  };
  return { folders, stray: others.filter((f) => !isModule(f)) };
}

export interface Violation {
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly fix: string;
}

/** Add `more` to `to`. (`to.push(...more)` throws on a list too long to be arguments, and a broken
 *  recipe can have a million findings.) */
export function append<T>(to: T[], more: Iterable<T>): void {
  for (const x of more) to.push(x);
}

/** A GitHub annotation: the finding shows on the changed line of the pull request. */
export function annotation(v: Violation): string {
  const esc = (s: string): string =>
    s.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  const file = esc(v.file).replaceAll(':', '%3A').replaceAll(',', '%2C');
  return `::error file=${file},line=${v.line}::${esc(`${v.message}\nfix: ${v.fix}`)}`;
}

/** Print violations (or JSON) and return the exit code. */
export function report(name: string, violations: readonly Violation[], json: boolean): number {
  if (json) console.log(JSON.stringify({ ok: violations.length === 0, check: name, violations }));
  else if (violations.length === 0) console.log(`✔ ${name}`);
  else {
    console.error(`✗ ${name}: ${violations.length} violation(s)`);
    for (const v of violations)
      console.error(`  ${v.file}:${v.line}  ${v.message}\n    fix: ${v.fix}`);
    if (process.env['GITHUB_ACTIONS'] === 'true')
      for (const v of violations.slice(0, 10)) console.log(annotation(v));
  }
  return violations.length === 0 ? 0 : 1;
}
