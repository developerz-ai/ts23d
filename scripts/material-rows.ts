// Guard: many recipes in one process agree on their materials (D238, D299). The gallery worker,
// `t3d build recipes/*/*.ts` and the MCP server load many at once, and a material's row on the trim
// sheet must come from its definition alone, never from what was loaded before it.
// This loads every library material (creature, CC0) and every recipe entry in ONE process and
// prints, as JSON, the row of every id. The test runs it twice, in opposite orders, and wants no
// error (two recipes that define one id differently) and the same rows from both.
// It compiles nothing: that no asset puts two materials on one row, and that an asset's materials
// and bytes are the same beside a stranger's material on every row, is asked where every asset is
// compiled anyway, in the recipes gate (scripts/lib/recipe-gate.ts, lib/strangers.ts).
//   bun scripts/material-rows.ts [--reverse]

import { join } from 'node:path';
import { loadAssets } from '../src/cli/load.ts';
import { CC0_MATERIALS, CREATURE_MATERIALS, defineMaterial } from '../src/material/index.ts';
import { customIds, customIndex } from '../src/material/slots.ts';
import { recipeFolders } from './lib/files.ts';

export interface RowReport {
  /** Custom strip row (0..13) per defined id; several ids may share one. */
  readonly rows: Readonly<Record<string, number>>;
  /** One line per module or library material that failed to load, a conflict between two included. */
  readonly errors: readonly string[];
}

/** What differs between two reports' maps (`key: a vs b`); empty when they agree. */
export function rowDiff(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): string[] {
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const said = (v: unknown): string => (v === undefined ? 'none' : String(v));
  return ids
    .filter((id) => said(a[id]) !== said(b[id]))
    .map((id) => `${id}: row ${said(a[id])} vs ${said(b[id])}`);
}

/** Load everything in this process, recipes first when `reverse`. */
export async function loadAll(reverse: boolean, cwd = process.cwd()): Promise<RowReport> {
  const errors: string[] = [];
  const library = [...Object.values(CREATURE_MATERIALS), ...CC0_MATERIALS];
  const { folders } = await recipeFolders(cwd);
  const steps: { name: string; load: () => unknown }[] = [
    ...library.map((def) => ({ name: `library '${def.id}'`, load: () => defineMaterial(def) })),
    ...folders.map(({ file }) => ({ name: file, load: () => loadAssets(join(cwd, file)) })),
  ];
  for (const step of reverse ? steps.reverse() : steps) {
    try {
      await step.load();
    } catch (e) {
      errors.push(`${step.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { rows: Object.fromEntries(customIds().map((id) => [id, customIndex(id)])), errors };
}

if (import.meta.main) {
  const result = await loadAll(process.argv.includes('--reverse'));
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = result.errors.length > 0 ? 1 : 0;
}
