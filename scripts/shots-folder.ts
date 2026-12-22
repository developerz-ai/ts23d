// One recipe folder's committed renders in ONE process: `t3d shot`, `hero` (path traced), `blueprint`
// and `icon` run in-process through the CLI's own `run()`, so the recipe and the library load once
// instead of four times, and the four commands share one compile per asset and LOD
// (`shareCompiles`, src/cli/compile-cache.ts): before that each command compiled LOD0 again
// (human_head about 55 s per command). The output bytes are the four separate commands' bytes
// (same code path, same flags; the `renders` gate step fails on any difference from the committed out/).
// One process per folder, never one for every folder: recipes register materials globally and the
// painted trim sheet follows the registered set, so another recipe's materials would change pixels.
//   bun run scripts/shots-folder.ts recipes/t34/t34.ts recipes/t34/.out-tmp    (scripts/shots.ts runs it)

import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { shareCompiles } from '../src/cli/compile-cache.ts';
import { run } from '../src/cli/run.ts';
import { HERO_PATH } from '../src/render/index.ts';

/**
 * The committed hero is what critiques judge, so it is path traced (src/render/path/) at
 * HERO_PATH's size and sample count, plus denoise. Raise spp only with a fresh measurement.
 */
export const HERO_FLAGS: readonly string[] = [
  '--quality',
  'path',
  '--size',
  `${HERO_PATH.width}x${HERO_PATH.height}`,
  '--spp',
  String(HERO_PATH.spp),
];

/** Each render: a `t3d` command and its extra flags after `<file> --out <dir>`, in this order. */
export const RENDERS: readonly (readonly [string, ...string[]])[] = [
  ['shot'],
  ['hero', ...HERO_FLAGS],
  ['blueprint'],
  ['icon'],
];

/** The argv of every render of `file` into `out`. */
export const renderArgv = (file: string, out: string): string[][] =>
  RENDERS.map(([cmd, ...flags]) => [cmd, file, '--out', out, ...flags]);

/** Runs one `t3d` argv; resolves its exit code. */
export type Cli = (argv: readonly string[]) => Promise<number>;

/**
 * Every render in order, sharing compiles between them; stops at the first non-zero exit and
 * returns it (0 when all passed).
 */
export async function renderFolder(file: string, out: string, cli: Cli = run): Promise<number> {
  const stop = shareCompiles();
  try {
    for (const argv of renderArgv(file, out)) {
      const code = await cli(argv);
      if (code !== 0) return code;
    }
    return 0;
  } finally {
    stop();
  }
}

/** Drop what the commands share between assets (the index, the trim sheets): only out/<asset>/ is committed. */
export async function dropShared(out: string): Promise<void> {
  const shared = (await readdir(out)).filter(
    (f) => f === 'index.json' || f.startsWith('trim_sheet_'),
  );
  await Promise.all(shared.map((f) => rm(join(out, f))));
}

if (import.meta.main) {
  const [file, out] = process.argv.slice(2);
  if (!file || !out) {
    console.error(
      'usage: bun run scripts/shots-folder.ts <recipe.ts> <out dir>. fix: bun run shots <name>',
    );
    process.exit(2);
  }
  const code = await renderFolder(file, out);
  if (code === 0) await dropShared(out);
  process.exitCode = code;
}
