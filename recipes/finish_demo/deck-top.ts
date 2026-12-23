// What lies on the pallet's deck: far away the three boards painted on it, close by the grease a forklift
// has dripped on its front board, soaked in along the grain with no edge.

import {
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { rowUv } from '../_lib/surface/sheet-map.ts';
import { boardUv, LONG_BOARDS } from '../_lib/wood/long-boards.ts';
import { SAWN, sawnUv } from './sawn.ts';

const GREASE = hex('#1b1713');

/** The deck of a pallet of 1.2 × 0.8 m from above, its top at 0.144 m: 2 triangles, three boards. */
export function deckTop(color: Vec3): Mesh {
  const b = new MeshBuilder();
  const r = stripRect(LONG_BOARDS);
  const ids = (
    [
      [-0.6, -0.4],
      [0.6, -0.4],
      [0.6, 0.4],
      [-0.6, 0.4],
    ] as const
  ).map(([x, y]) =>
    // A board a third of the deck wide is painted 0.1 m wide.
    b.vertex({ p: [x, y, 0.144], n: [0, 0, 1], uv: rowUv(r, x * 0.375, y / 0.8 + 0.5), color }),
  );
  b.quad(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
  return mappedOnto(b.build(), LONG_BOARDS);
}

/** Colour of the level face of `m` at (`x`, `y`, `z`). */
function colorAt(m: Mesh, x: number, y: number, z: number): Vec3 {
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    if (ids.some((v) => Math.abs((m.positions[v * 3 + 2] ?? 0) - z) > 1e-5)) continue;
    const [a = [], b = [], c = []] = ids.map((v) => [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
    ]);
    const cross = (p: number[], q: number[], s: number[]): number =>
      ((q[0] ?? 0) - (p[0] ?? 0)) * ((s[1] ?? 0) - (p[1] ?? 0)) -
      ((q[1] ?? 0) - (p[1] ?? 0)) * ((s[0] ?? 0) - (p[0] ?? 0));
    const all = cross(a, b, c);
    if (all <= 0) continue;
    const p = [x, y];
    const w = [cross(p, b, c) / all, cross(a, p, c) / all, cross(a, b, p) / all];
    if (Math.min(...w) < -1e-6) continue;
    const at = (k: number): number =>
      ids.reduce((sum, v, i) => sum + (m.colors[v * 3 + k] ?? 0) * (w[i] ?? 0), 0);
    return [at(0), at(1), at(2)];
  }
  throw new Error(`no board under the grease at ${x}, ${y}`);
}

/** Rows across a spill: where, as a share of its half width, how far it has crept there, how far aside, and
 *  how wet it is. */
const ROWS = [
  [-1, 0.5, 0.16, 0],
  [-0.5, 0.92, -0.04, 1],
  [0.05, 1, 0.07, 1],
  [0.5, 0.78, -0.12, 1],
  [1, 0.4, -0.2, 0],
] as const;
const STEPS = [-1, -0.8, -0.45, 0.1, 0.6, 0.88, 1] as const;
/** The same at LOD1, for the one large spill: eighteen triangles, wet right up to their rim. */
const FAR_ROWS = [
  [-1.15, 0.5, 0.1, 0],
  [-0.45, 0.95, 0, 1],
  [0.45, 0.9, 0, 1],
  [1.15, 0.45, -0.15, 0],
] as const;
const FAR_STEPS = [-1.1, -0.65, 0.65, 1.1] as const;

/** Grease in `board` (its middle across the deck and its width) of the worn `deck`, whose top lies at `z`:
 *  a spill beside the cask, longer along the grain than across it, and the drips of its trail. */
export function greased(
  deck: Mesh,
  [mid, wide]: readonly [number, number],
  z: number,
  lod: 0 | 1,
): Mesh {
  const [across, steps] = lod === 0 ? [ROWS, STEPS] : [FAR_ROWS, FAR_STEPS];
  const spills = [
    { x: 0.12, y: 0.01, long: 0.13, broad: 0.043, much: 0.94 },
    { x: 0.285, y: -0.018, long: 0.034, broad: 0.015, much: 0.85 },
    { x: 0.35, y: -0.004, long: 0.016, broad: 0.009, much: 0.75 },
    { x: 0.44, y: -0.03, long: 0.022, broad: 0.011, much: 0.7 },
  ];
  return merge(
    spills.slice(0, lod === 0 ? spills.length : 1).map(({ x, y, long, broad, much }) => {
      const b = new MeshBuilder();
      const rows = across.map(([off, reach, aside, wet]) =>
        steps.map((t) => {
          const p: Vec3 = [x + long * (t * reach + aside), mid + y + off * broad, z + 0.0006];
          const wood = colorAt(deck, p[0], p[1], z);
          const k = much * wet * (lod === 0 ? 1 - t * t * t * t : Math.abs(t) < 1 ? 1 : 0);
          const mix = (c: 0 | 1 | 2): number => wood[c] + (GREASE[c] - wood[c]) * k;
          return b.vertex({
            p,
            n: [0, 0, 1],
            uv: sawnUv(0, boardUv(0, p[0], (p[1] - mid) / wide + 0.5, wide)),
            color: [mix(0), mix(1), mix(2)],
          });
        }),
      );
      for (let r = 0; r + 1 < rows.length; r++)
        for (let c = 0; c + 1 < steps.length; c++) {
          const [low = [], high = []] = [rows[r], rows[r + 1]];
          b.quad(low[c] ?? 0, low[c + 1] ?? 0, high[c + 1] ?? 0, high[c] ?? 0);
        }
      return mappedOnto(b.build(), SAWN);
    }),
  );
}
