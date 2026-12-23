// Conventions rule: a recipe's tests share its compiles. A sculpted asset takes seconds to build, and a
// file whose every case called `compile(rock, { lod: 0 })` spent 75 s on what takes 11 (D1260).
// `compiled(rock, 0)` of /testing builds it once. To prove that two builds give the same bytes a test
// does need two: `toGlb(compile(…))` is left alone, and so is a compile with options of its own.

import type { Source } from './conventions.ts';
import type { Violation } from './lib/files.ts';

/** An asset by its name, and nothing asked for but a LOD and a seed. */
const AGAIN =
  /(?<!toGlb\(\s*)\bcompile\(\s*([A-Za-z_$][\w$.]*)\s*,\s*\{\s*lod\b[^{},]*(?:,\s*seed\b[^{},]*)?,?\s*\}\s*,?\s*\)/g;

export const compilesAgain = (s: Source): Violation[] =>
  [...s.text.matchAll(AGAIN)].map((m) => ({
    file: s.file,
    line: s.text.slice(0, m.index).split('\n').length,
    message: `compiles '${m[1]}' for itself; the tests of a recipe share what is built`,
    fix: `compiled(${m[1]}, lod) from '@developerz.ai/ts23d/testing' (read it, never write into its arrays)`,
  }));
