// A far LOD that takes much longer to build than the near one. It holds a hundredth of the triangles, so
// the time goes into deriving it (every point against every other, say), and whoever opens the asset in
// the gallery or builds it pays for it. A note, never a failure: seconds depend on the machine.

import type { Violation } from './files.ts';

/** Slower than LOD0 by this factor, and by more than a busy machine explains. */
const TIMES = 10;
const LEAST_MS = 1000;

/** `ms`: how long LOD0, 1 and 2 of `asset` took to compile. */
export const farCost = (file: string, asset: string, ms: readonly number[]): Violation[] =>
  ms.flatMap((took, lod) =>
    lod > 0 && took > LEAST_MS && took > TIMES * (ms[0] ?? 0)
      ? [
          {
            file,
            line: 1,
            message: `${asset}: LOD${lod} takes ${(took / 1000).toFixed(1)} s to compile, LOD0 ${(ms[0] ?? 0).toFixed(0)} ms`,
            fix: `bun --cpu-prof -e "const { compile } = await import('./src/index.ts'); const m = await import('./${file}'); compile(m.${asset}, { lod: ${lod} })" shows where; loop over typed arrays, not over an object a point`,
          },
        ]
      : [],
  );
