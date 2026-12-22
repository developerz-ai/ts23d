// Where this copy of ts23d lives on disk. The same code runs from src/cli/ (a checkout) and from
// dist/ (the npm package), where the bundler may put any module in a shared chunk one folder up, so
// files are found by walking up, never by counting `..`.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Ts23dError } from '../core/index.ts';

/** The nearest folder at or above `from` that holds package.json. */
export function packageRoot(from: string = import.meta.dir): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) return dir;
    if (dirname(dir) === dir)
      throw new Ts23dError('T3D_RECIPE_NOT_FOUND', {
        cause: `no package.json above ${from}: this copy of t3d is not inside its package`,
        fix: 'reinstall it: bun add -d @developerz.ai/ts23d',
      });
  }
}

/**
 * The CLI entry a child process runs: `bin.ts` beside this file (source), `bin.js` (the published
 * dist/cli/), `cli/bin.js` (dist/ when bundled into a chunk), else the script Bun started with.
 */
export function cliEntry(dir: string = import.meta.dir, main: string = Bun.main): string {
  return (
    [join(dir, 'bin.ts'), join(dir, 'bin.js'), join(dir, 'cli', 'bin.js')].find((f) =>
      existsSync(f),
    ) ?? main
  );
}
