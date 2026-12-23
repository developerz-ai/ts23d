// A strip's pattern enlarged both ways alike. Far off, a band laid wider than it was painted grows across
// the strip only: bricks became patches, boards lost their width.

import type { Mesh } from '@developerz.ai/ts23d';

/** `m`, whose bands are `k` times as wide as they were painted, with its pattern `k` times as long too. */
export const evenly = (m: Mesh, k: number): Mesh => ({
  ...m,
  uvs: m.uvs.map((c, i) => (i % 2 ? c : c / k)),
});
