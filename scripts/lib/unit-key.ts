// The content key of a recipe unit: two trees with the same key do the same work and get the same
// result, because builds are deterministic (same source + seed = same bytes). It hashes
//   - the code that runs, bundled, so tree shaking keeps only what it reaches. An edit to a comment,
//     a type, a doc or an unrelated kind leaves the key alone, and a barrel import does not tie every
//     recipe to every module. A recipe and its own tests are ONE bundle: they are proven together,
//     and a bundle per test read the library three times as often. Two recipes never are: bundled
//     together, entries keep each other's code.
//   - the files that code reads: the recipe folder (committed renders, manifest, README, neural
//     records), minus its .ts (they are in the bundles)
//   - what else could move a byte: the Bun version, the caller's `extra`
// `ignoreDCEAnnotations`: package.json says `sideEffects: false`, but recipes register materials on
// import; honouring it would drop a module whose edit does change the output.

import { Glob } from 'bun';
import { isScratch } from '../../src/cli/scratch.ts';
import { pool } from './pool.ts';

/** Bump when the meaning of a stored result changes. */
const FORMAT = 1;

const sha = (x: string | Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(x).digest('hex');

/** Hash of the bundle of these entries. Throws with the bundler's message when one does not resolve or
 *  parse. */
export async function codeHash(
  entries: string | readonly string[],
  root = process.cwd(),
): Promise<string> {
  const all = [entries].flat();
  const built = await Bun.build({
    entrypoints: all.map((entry) => `${root}/${entry}`),
    root,
    target: 'bun',
    packages: 'external',
    minify: { whitespace: true },
    ignoreDCEAnnotations: true,
    throw: false,
  });
  if (!built.success)
    throw new Error(
      `${all.join(', ')} does not bundle: ${built.logs.join('\n')}. fix: bun run typecheck`,
    );
  const texts = await Promise.all(built.outputs.map((o) => o.text()));
  return sha(texts.join('\0'));
}

/**
 * Not part of the asset: a lock or draft of t3d (src/cli/scratch.ts), code (in the bundles), machine-local model outputs, a render in
 * progress. Everything else under the committed out/ is, whatever its name.
 */
const skipped = (f: string): boolean =>
  f.split('/').some(isScratch) ||
  (!/^recipes\/[^/]+\/out\//.test(f) && /\.ts$|\/neural\/[^/]+\/local-|\/\.out-/.test(f));

/** `path sha256` of every data file under `dir`, hidden ones too, sorted. */
export async function dataHashes(dir: string, root = process.cwd()): Promise<string[]> {
  const files: string[] = [];
  for await (const f of new Glob(`${dir}/**/*`).scan({ cwd: root, dot: true }))
    if (!skipped(f)) files.push(f);
  return pool(files.sort(), 16, async (f) => `${f} ${sha(await Bun.file(`${root}/${f}`).bytes())}`);
}

export interface KeyParts {
  /** Bundle hashes, in a fixed order. */
  readonly code: readonly string[];
  /** `dataHashes` of the folder and any other file read. */
  readonly data: readonly string[];
  readonly extra?: readonly string[];
}

export const unitKey = (p: KeyParts): string =>
  sha(JSON.stringify([FORMAT, Bun.version, p.code, p.data, p.extra ?? []]));
