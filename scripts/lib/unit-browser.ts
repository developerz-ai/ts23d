// The second half of a `gate` unit: the recipe also compiles where the gallery compiles it, in a
// visitor's browser. Bun has Buffer, process, every node: module and a deep stack, so a recipe that
// needs one of them passes all other checks and fails on the page. This runs the site's own worker in
// Node (V8, as in Chrome) without them (apps/site/browser-run.ts), for every asset at every LOD.

import { basename, dirname } from 'node:path';
import { compileInBrowser } from '../../apps/site/browser-run.ts';
import type { Violation } from './files.ts';

/** The slowest folder (five heads) takes 41 s on a desktop; CI has slower cores, and shares them. */
const DEADLINE_MS = 15 * 60_000;

const FIX =
  'use only what a browser has. Two usual causes: (1) a name of Node or Bun (Buffer, process, Bun, a node: module): use Uint8Array, DataView, TextDecoder; (2) one call with thousands of arguments (Math.max(...heights), list.push(...points)), more than the 500 KB stack of a browser worker holds: write a loop';

/** Node on this machine; null when there is none. */
export const nodePath = (): string | null => Bun.which('node');

const INSTALL = 'install Node 22 or newer';
/** What a run of gates says, once, where there is no Node. In CI it is a finding: nobody reads notes. */
export const NO_NODE = `no Node on this machine, so no recipe was compiled as in a browser (CI does it). fix: ${INSTALL}`;

export interface BrowserProof {
  readonly violations: readonly Violation[];
  readonly cpu: number;
  readonly rss: number;
}

/** Compile `assets` of the recipe folder `dir` as the gallery does; a finding for each that fails. */
export async function browserGate(
  { dir, file }: { readonly dir: string; readonly file: string },
  assets: readonly string[],
  node: string | null,
  env: Readonly<Record<string, string | undefined>> = process.env,
  deadline = DEADLINE_MS,
): Promise<BrowserProof> {
  if (node === null) {
    const message = 'CI found no Node, so nothing says that this recipe compiles in a browser';
    const violations = env['CI'] ? [{ file, line: 1, message, fix: INSTALL }] : [];
    return { violations, cpu: 0, rss: 0 };
  }
  const run = await compileInBrowser([{ folder: basename(dir), assets, lods: [0, 1, 2] }], {
    node,
    deadline,
    recipes: dirname(dir),
  });
  /** An asset's LODs by what they fail with: a module that does not load fails all three alike. */
  const failed = new Map<string, string[]>();
  for (const { asset, lod, error } of run.compiled) {
    if (error === undefined) continue;
    const what = `does not compile in a browser: ${error}`;
    const lods = failed.get(`${asset}\0${what}`) ?? [];
    failed.set(`${asset}\0${what}`, [...lods, `LOD${lod}`]);
  }
  const violations = [...failed].map(([key, lods]): Violation => {
    const [asset, what] = key.split('\0');
    return { file, line: 1, message: `${asset} ${lods.join(', ')} ${what}`, fix: FIX };
  });
  return { violations, cpu: run.cpu, rss: run.rss };
}
