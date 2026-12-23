// One quad that shows three of the stand's boards side by side: what a plank floor is from afar.

import { type Mesh, MeshBuilder, mappedOnto, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { rowUv } from '../_lib/surface/sheet-map.ts';
import { LONG_BOARDS } from '../_lib/wood/long-boards.ts';

/** One quad as three boards side by side: its corners from the start of the first board, along it, and round
 *  to where the first starts on the far side; `wide` metres to a board. */
export function threeBoards(
  corners: readonly [Vec3, Vec3, Vec3, Vec3],
  n: Vec3,
  long: number,
  wide: number,
  color: Vec3,
): Mesh {
  const b = new MeshBuilder();
  const u = (long * 0.1) / wide;
  const r = stripRect(LONG_BOARDS);
  const uv = [rowUv(r, 0, 0), rowUv(r, u, 0), rowUv(r, u, 1), rowUv(r, 0, 1)] as const;
  const [i, j, k, l] = [0, 1, 2, 3].map((c) =>
    b.vertex({ p: corners[c] ?? [0, 0, 0], n, uv: uv[c] ?? [0, 0], color }),
  );
  b.quad(i ?? 0, j ?? 0, k ?? 0, l ?? 0);
  return mappedOnto(b.build(), LONG_BOARDS);
}
