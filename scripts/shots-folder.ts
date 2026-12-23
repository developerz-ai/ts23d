// One recipe folder's committed renders in ONE process: `t3d shot`, `hero` (path traced), `blueprint`
// and `icon` run in-process through the CLI's own `run()`, so the recipe and the library load once
// instead of four times, and the four commands share one compile per asset and LOD
// (`shareCompiles`, src/cli/compile-cache.ts): before that each command compiled LOD0 again
// (human_head about 55 s per command). The hero traces on worker threads, so blueprint and icon are
// drawn on the main thread meanwhile. The output bytes are the four separate commands' bytes (same
// code path, same flags; the `renders` gate step fails on any difference from the committed out/).
// One process per folder, never one for every folder: recipes register materials globally and the
// painted trim sheet follows the registered set, so another recipe's materials would change pixels.
//   bun run scripts/shots-folder.ts recipes/t34/t34.ts recipes/t34/.out-tmp    (scripts/shots.ts runs it)

import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { shareCompiles } from '../src/cli/compile-cache.ts';
import type { AssetManifest } from '../src/cli/manifest.ts';
import { run } from '../src/cli/run.ts';
import { HERO_PATH } from '../src/render/index.ts';
import { handedOff } from '../src/render/path/parallel.ts';
import { QA_BASELINE, type QaBaseline } from './lib/qa-baseline.ts';
import { onlyKnown } from './lib/qa-ratchet.ts';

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

/** Runs `lines` one after another; stops at the first non-zero exit and returns it, or before the
 *  next one when `over` says that something beside them failed. */
async function inTurn(
  lines: readonly (readonly string[])[],
  cli: Cli,
  over: () => boolean = () => false,
): Promise<number> {
  for (const argv of lines) {
    if (over()) return 0;
    const code = await cli(argv);
    if (code !== 0) return code;
  }
  return 0;
}

/**
 * Every render, sharing compiles between them; those after the hero start once it is on its
 * workers (`busy`), or done. Returns the first non-zero exit in the order of `RENDERS`, and starts
 * nothing after it is known (0 when all passed).
 */
export async function renderFolder(
  file: string,
  out: string,
  cli: Cli = run,
  busy: () => Promise<void> = handedOff,
  baseline: QaBaseline = QA_BASELINE,
): Promise<number> {
  const lines = renderArgv(file, out);
  const hero = lines.findIndex(([cmd]) => cmd === 'hero');
  const stop = shareCompiles();
  try {
    const before = await inTurn(lines.slice(0, hero), cli);
    // `shot` wrote its files and exits 1 on any QA finding, also on one the ratchet knows.
    if (before !== 0 && !(before === 1 && (await knownOnly(out, baseline)))) return before;
    const away = busy().then(() => 0);
    let failed = false;
    // Noted by the hero itself, before anyone who waits for it goes on.
    const traced = inTurn(lines.slice(hero, hero + 1), async (argv) => {
      try {
        const code = await cli(argv);
        failed = code !== 0;
        return code;
      } catch (e) {
        failed = true;
        throw e;
      }
    });
    const early = await Promise.race([away, traced]);
    if (early !== 0) return early;
    await setImmediate(); // it may fail at the very moment its workers take over: let it say so
    const rest = inTurn(lines.slice(hero + 1), cli, () => failed);
    const [code, after] = await Promise.all([traced, rest]);
    return code || after;
  } finally {
    stop();
  }
}

/** What a manifest says of QA; undefined when it is missing, cut short or no manifest. */
async function qaIn(path: string): Promise<Pick<AssetManifest, 'name' | 'qa'> | undefined> {
  try {
    const m = (await Bun.file(path).json()) as Partial<AssetManifest> | null;
    const { name, qa } = m ?? {};
    return typeof name === 'string' &&
      typeof qa?.pass === 'boolean' &&
      Array.isArray(qa.findings) &&
      qa.findings.every((f: unknown) => typeof f === 'object' && f !== null)
      ? { name, qa }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Every asset folder under `out` has a manifest that passes QA or fails it by findings of
 *  scripts/lib/qa-baseline.ts alone, and at least one does fail: that is what the exit code was
 *  about. Whatever cannot be read says nothing, so the exit code stands. */
export async function knownOnly(out: string, baseline = QA_BASELINE): Promise<boolean> {
  let failed = 0;
  for (const e of await readdir(out, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue;
    const told = await qaIn(join(out, e.name, 'manifest.json'));
    if (!told) return false;
    const { name, qa } = told;
    if (qa.pass) continue;
    if (!onlyKnown(name, qa.findings, baseline)) return false;
    failed++;
  }
  return failed > 0;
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
