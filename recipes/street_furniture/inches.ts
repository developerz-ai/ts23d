// The drawings and catalogues behind this set are in inches; this is where they become metres.

import type { Vec2 } from '@developerz.ai/ts23d';

export const IN = 0.0254;

/** One ring of a turned profile as read off a drawing: [radius, height] in inches and the last LOD
 *  that still has the point. */
export type Row = readonly [number, number, 0 | 1 | 2];

/** The rings a LOD keeps, in metres. */
export const rows = (r: readonly Row[], lod: number): Vec2[] =>
  r.filter((q) => q[2] >= lod).map((q) => [q[0] * IN, q[1] * IN]);
