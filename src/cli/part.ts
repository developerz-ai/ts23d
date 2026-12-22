// The process a build starts to do one part of its work on another core (helpers.ts): it loads the
// recipe, compiles what the part needs and prints the result as one envelope. Same code, same
// recipe, same flags, so the same bytes as the build doing it itself. Internal: `bin.ts` runs it for
// `@part`, no `t3d` command does. The recipe's own output is dropped, the build prints it already.

import { type Lod, Ts23dError } from '../core/index.ts';
import type { Finding } from '../qa/index.ts';
import { parseArgs } from './args.ts';
import { qaOf } from './build-one.ts';
import { compileOnce } from './compile-cache.ts';
import { loadAssets } from './load.ts';
import { drawLooks, type Look } from './looks.ts';
import { provideRecipeNeural } from './neural-store.ts';
import { prepare } from './prepare.ts';
import { envelope, jsonStdout } from './report.ts';

export const PART = '@part';
export type PartName = 'looks' | 'qa';

/** A drawn image as it crosses the pipe. */
export interface SentLook extends Omit<Look, 'png'> {
  readonly base64: string;
}
export interface PartResult {
  readonly looks?: readonly SentLook[];
  readonly findings?: readonly Finding[];
}

/** `@part <looks|qa> <file> <asset> <the build's own argv…>`. */
export async function partMain(argv: readonly string[]): Promise<number> {
  jsonStdout();
  const [part, file = '', name = '', ...line] = argv;
  const args = parseArgs(line);
  await prepare(part === 'looks');
  const assets = await loadAssets(file);
  await provideRecipeNeural(
    file,
    assets.map((a) => a.name),
    args.requireNeural,
  );
  const asset = assets.find((a) => a.name === name);
  if (!asset)
    throw new Ts23dError('T3D_NO_ASSET_EXPORT', {
      cause: `${file} exports no asset '${name}' any more`,
      fix: 'the recipe changed while it was being built: build it again',
    });
  const result: PartResult =
    part === 'looks'
      ? {
          looks: drawLooks(asset, args).map(({ key, file: f, png }) => ({
            key,
            file: f,
            base64: Buffer.from(png).toString('base64'),
          })),
        }
      : {
          findings: qaOf(
            asset,
            args.lods.map((lod: Lod) => compileOnce(asset, { lod })),
          ),
        };
  envelope(true, result);
  return 0;
}
