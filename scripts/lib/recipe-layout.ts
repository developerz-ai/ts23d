// The recipes/ layout as checks over file names and imports: one asset per folder, folders that do not
// reach into each other. Read by the `conventions` step; the folders themselves are proven by
// scripts/units.ts.

import { recipeFolders, type Violation } from './files.ts';
import { crossRecipeImports } from './recipe-imports.ts';

/** Ways to read something the stored pass of a folder does not know about. */
const READS =
  /from ['"](node:)?(fs|fs\/promises|child_process|https?|net)['"]|\bBun\.(file|spawn|spawnSync|Glob)\(|\b(fetch|expectImageClose|loadAssets)\(/;
/** Run by hand to rebuild a committed module; no recipe imports it. */
const TOOLS: ReadonlySet<string> = new Set(['recipes/_lib/face/base/extract.ts']);

/**
 * Recipe code and a recipe folder's own tests only import: the folder's result is reused until its
 * code, its files or what they import change. Tests under recipes/_* always run, so they may read.
 */
export function readsFiles(file: string, text: string): Violation[] {
  const shared = file.split('/')[1]?.startsWith('_');
  if (TOOLS.has(file) || (shared && file.endsWith('.test.ts'))) return [];
  const at = text.split('\n').findIndex((l) => !/^\s*(\/\/|\*)/.test(l) && READS.test(l));
  return at === -1
    ? []
    : [
        {
          file,
          line: at + 1,
          message:
            'recipe code reads a file or runs a process: the folder is not proven again when that input changes',
          fix: 'import the data as a module, or move the test to src/, scripts/ or recipes/_lib/ (those always run)',
        },
      ];
}

export async function recipeLayout(
  sources: readonly { readonly file: string; readonly text: string }[],
): Promise<Violation[]> {
  const { stray } = await recipeFolders();
  return [
    ...stray.map((file) => ({
      file,
      line: 1,
      message:
        "not an asset folder: recipes hold recipes/<name>/<name>.ts plus that folder's modules",
      fix: 'move it to recipes/<name>/<name>.ts, or into recipes/_lib/ if it is a shared helper',
    })),
    ...sources.flatMap((s) => [
      ...crossRecipeImports(s.file, s.text),
      ...readsFiles(s.file, s.text),
    ]),
  ];
}
