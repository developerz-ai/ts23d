// "Did you mean": the closest known word for a typo, and the user's own line with the typo put
// right, so the fix of a usage error can be pasted back into the shell as it is.

import type { Ts23dError } from '../core/index.ts';
import { usage } from './flags.ts';

/** Edit distance (insert, delete, replace). */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(
        Math.min(
          (row[j] ?? 0) + 1,
          (next[j - 1] ?? 0) + 1,
          (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}

/** How far `word` is from `known`, or from its beginning: a cut-off word is a near miss too. */
export const miss = (word: string, known: string): number =>
  Math.min(distance(word, known), 1 + distance(word, known.slice(0, word.length)));

/** The candidate nearest to `word` (ties: first listed). */
export function closest(word: string, candidates: readonly string[]): string {
  // `-o` is a short flag t3d does not have: the long flag with that letter beats edit distance
  // (which would pick `-h`).
  const short = /^-([a-z])$/i.exec(word)?.[1];
  const long = short && candidates.find((c) => c.startsWith(`--${short}`));
  if (long) return long;
  let best = candidates[0] ?? '';
  for (const c of candidates) if (miss(word, c) < miss(word, best)) best = c;
  return best;
}

/** `bun run t3d <argv…>` as typed in a shell: arguments with spaces or shell characters are quoted. */
export const shellLine = (argv: readonly string[]): string =>
  ['bun', 'run', 't3d', ...argv]
    .map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`))
    .join(' ');

/** `line` with its word `at` replaced by `right`. */
const corrected = (line: readonly string[], at: number, right: string): string =>
  shellLine(at < 0 ? line : [...line.slice(0, at), right, ...line.slice(at + 1)]);

/**
 * The usage error for `word`, a `what` (flag, command…) that `t3d <line…>` does not know: names
 * the closest known one (or `near`) and shows the line with it. `at`: where the word stands, when
 * an earlier one may be the same (`t3d blender session session`).
 */
export function unknownWord(
  what: string,
  word: string,
  known: readonly string[],
  line: readonly string[],
  near = closest(word, known),
  at = line.indexOf(word),
): Ts23dError {
  // A subcommand's error names all the words before it: `t3d blender session frobnicate`.
  const before = what === 'command' ? line.slice(0, Math.max(0, at)) : [line[0]];
  const cmd = before.join(' ');
  return usage(
    `unknown ${what} ${what === 'flag' ? word : `"${word}"`}${cmd ? ` for t3d ${cmd}` : ''}`,
    `did you mean ${near}? ${corrected(line, at, near)}   (${known.length <= 12 ? `known: ${known.join(' ')}` : `t3d ${cmd ? `${cmd} ` : ''}--help lists them`})`,
  );
}
