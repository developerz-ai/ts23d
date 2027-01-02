// Build the recipes PUBLISHING.md promises will work without the model outputs omitted at pack time.

import { Ts23dError } from '../src/core/index.ts';

export const PACKED_CPU_RECIPES = ['ranger', 'human_head'] as const;

function fail(cause: string): never {
  throw new Ts23dError('T3D_RELEASE', {
    cause: `pack smoke failed: ${cause}`,
    fix: 'step 8: reconcile the passing recipes with PUBLISHING.md and reproduce with `bun run scripts/pack-smoke.ts`',
  });
}

/** Read every passing clause without including the model-only exclusions after it. */
export function documentedPackedRecipes(publishing: string): string[] {
  const clauses = publishing.matchAll(
    /From `node_modules`,\s+([^;]+?)\s+build their CPU tier \(QA PASS\)/g,
  );
  return Array.from(clauses).flatMap(([, names]) =>
    Array.from((names ?? '').matchAll(/`([a-z0-9_]+)`/g), (m) => m[1] ?? ''),
  );
}

export function buildPackedRecipes(
  app: string,
  publishing: string,
  sh: (step: string, cmd: string[], cwd: string) => string,
): void {
  const documented = documentedPackedRecipes(publishing);
  if (documented.toSorted().join() !== PACKED_CPU_RECIPES.toSorted().join())
    fail(
      `PUBLISHING.md names [${documented.join(', ')}]; the check expects [${PACKED_CPU_RECIPES.join(', ')}]`,
    );

  const installed = 'node_modules/@developerz.ai/ts23d';
  for (const name of PACKED_CPU_RECIPES) {
    const output = sh(
      `8 packed recipe ${name}`,
      [
        process.execPath,
        `${installed}/dist/cli/bin.js`,
        'build',
        `${installed}/recipes/${name}/${name}.ts`,
        '--out',
        'packed-recipes',
        '--size',
        '160x90',
        '--sheet-size',
        '512',
      ],
      app,
    );
    const summary = output.split('\n').find((line) => line.startsWith(`${name}  QA PASS  tris `));
    if (!summary) fail(`no QA PASS for the installed ${name} recipe:\n${output.trim()}`);
    console.log(`✔ (8) ${summary}`);
  }
}
