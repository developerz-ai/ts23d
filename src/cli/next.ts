// The last line of a failed run: the one command to run next. After a slit it is the picture of the
// slits, after a back of a face that of the backs, after a wrong size the measured drawing; otherwise
// the same command again, for the files that failed only. Human output (stderr); under --json every
// error carries its own `fix`.

import { join } from 'node:path';
import type { Args } from './args.ts';
import { nearestRecipe } from './entries.ts';
import type { Failed } from './report.ts';
import { shellLine } from './suggest.ts';
import { buildFlags } from './watch.ts';

/** Gate → the command that shows what it means, and the file to look at in the asset's folder. */
const SHOWN: Readonly<Record<string, readonly [cmd: string, image: string]>> = {
  backs: ['review', 'review/backs.png'],
  gaps: ['gaps', 'gaps/overlay.png'],
  joints: ['blueprint', 'blueprint.png'],
  measures: ['blueprint', 'blueprint.png'],
  proportions: ['blueprint', 'blueprint.png'],
};

/** The gate whose picture explains a finding; none for a misspelt part name: the text says it all. */
export const gateShown = (f?: { readonly gate: string; readonly message: string }) =>
  f && !f.message.includes('no part matches') ? f.gate : undefined;

/** An asset that failed QA, with the gate of its first finding. */
interface Red {
  readonly file: string;
  readonly asset?: string;
  readonly gate?: string | undefined;
}

export function nextLine(
  args: Pick<Args, 'cmd' | 'out'>,
  argv: readonly string[],
  failed: readonly Failed[],
  red: readonly Red[],
): string | undefined {
  const { flags } = buildFlags(argv);
  // A path that names no recipe: the same command on the one it most likely means.
  if (failed.length > 0 && failed.every((f) => f.error.code === 'T3D_RECIPE_NOT_FOUND')) {
    const meant = failed.flatMap((f) => nearestRecipe(f.file) ?? []);
    const again = [...new Set([...meant, ...red.map((r) => r.file)])];
    if (again.length === 0) return undefined;
    return `next: ${red.length ? 'fix the recipe, then ' : ''}${shellLine([args.cmd, ...again, ...flags])}`;
  }
  const files = [...new Set([...failed, ...red].map((f) => f.file))];
  if (files.length === 0) return undefined;
  const first = red[0];
  const shown = failed.length === 0 && first?.gate ? SHOWN[first.gate] : undefined;
  if (shown && first)
    return `next: ${shellLine([shown[0], first.file, '--out', args.out])}   (READ ${join(args.out, first.asset ?? '<asset>', shown[1])}, fix the recipe, build again)`;
  return `next: fix the recipe, then ${shellLine([args.cmd, ...files, ...flags])}`;
}

export function nextAfter(
  args: Args,
  argv: readonly string[],
  failed: readonly Failed[],
  red: readonly Red[],
): void {
  const line = nextLine(args, argv, failed, red);
  if (line && !args.json) console.error(line);
}
