// The triangle-band ratchet: assets over their class band (scripts/lib/budget-bands.ts) on
// 2026-11-19, with the counts they shipped then and what their owner should do next. Listed assets
// warn while they do not grow; an asset fixed (inside its band, or a README `Budget why:` line)
// must be deleted here. Only ever delete entries: scripts/budget-bands.test.ts freezes the list.

import type { Triple } from './budget-bands.ts';

export interface BaselineEntry {
  /** LOD0 / LOD1 / LOD2 triangles shipped when recorded; the asset may not grow past them. */
  readonly triangles: Triple;
  /** The recommendation: reduce to the band, or the reason to write as `Budget why:`. */
  readonly next: string;
}

export const BUDGET_BASELINE: Readonly<Record<string, BaselineEntry>> = {
  asteroid: {
    triangles: [17000, 1356, 148],
    next: 'LOD0 only: write why a rock that fills the screen needs it, or reduce to 10k',
  },
  asteroid_b: {
    triangles: [15705, 1473, 140],
    next: 'LOD0 only: write why a rock that fills the screen needs it, or reduce to 10k',
  },
  asteroid_c: {
    triangles: [17523, 1485, 148],
    next: 'LOD0 only: write why a rock that fills the screen needs it, or reduce to 10k',
  },
  boxcar: {
    triangles: [18534, 7330, 1040],
    next: 'reduce LOD2 to 800 (trucks as blocks)',
  },
  boxcar_nw: {
    triangles: [19002, 7604, 1056],
    next: 'reduce LOD2 to 800 (trucks as blocks)',
  },
  cargo_container_scifi: {
    triangles: [16136, 6712, 170],
    next: 'reduce to 10k/1.5k/40: a container LOD2 is a box',
  },
  rts_barracks: {
    triangles: [34808, 6518, 654],
    next: 'reduce to 20k/6k/800 (RTS crowd view)',
  },
  rts_barracks_damaged: {
    triangles: [33482, 6770, 842],
    next: 'reduce to 20k/6k/800 (RTS crowd view)',
  },
};
