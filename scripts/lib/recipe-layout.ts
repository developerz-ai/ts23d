// The recipes/ layout as checks over file names and imports: one asset per folder, folders that do not
// reach into each other. Read by the `conventions` step; the folders themselves are proven by
// scripts/units.ts.

import { recipeFolders, type Violation } from './files.ts';
import { crossRecipeImports } from './recipe-imports.ts';

/** Reading a file from a folder test would be an input its stored pass does not know about. */
const READS = /\b(Bun\.file|Bun\.spawn(Sync)?|Bun\.Glob|readFile(Sync)?|readdir(Sync)?|fetch)\(/;

/** A recipe folder's own test may only import: its gate result is reused until an import changes. */
export function readingTests(file: string, text: string): Violation[] {
  if (!file.endsWith('.test.ts') || file.split('/')[1]?.startsWith('_')) return [];
  const at = text.split('\n').findIndex((l) => READS.test(l));
  return at === -1
    ? []
    : [
        {
          file,
          line: at + 1,
          message:
            'a recipe test reads a file or runs a process: its result is reused until its code changes, so that input would be missed',
          fix: 'import what it checks, or move the test to src/, scripts/ or recipes/_lib/ (those always run)',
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
      ...readingTests(s.file, s.text),
    ]),
  ];
}
