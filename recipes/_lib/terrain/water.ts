// A river on a terrain tile: its bed cut into the ground and its surface laid in the bed. The
// water stands at one level from bank to bank and falls downstream, and the ground under it is cut
// below that level first, so the surface shows along its whole length at every LOD. (A ribbon
// draped over uncut ground sank under every hump between two of its rows: a chain of dark blobs.)

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type TerrainGrid,
  type Vec3,
} from '@developerz.ai/ts23d';
import { pathDistance } from './cliff.ts';
import { gridMap } from './maps.ts';
import { TERRAIN_WATER } from './materials.ts';
import { STRIP_INSET } from './strip-inset.ts';

export interface River {
  /** Plan points of the centre line, downstream last; it may run past the tile's edge. */
  readonly path: readonly (readonly [number, number])[];
  /** Width at (x, y), m. */
  readonly width: (x: number, y: number) => number;
  /** Water level at (x, y), m. */
  readonly level: (x: number, y: number) => number;
}

/**
 * `g` with the river's bed cut into it: `depth` m deep at the centre line, just under the water a
 * cell past each bank, and banks no steeper than `bank` (rise over run) for `reach` m beyond.
 * Ground already lower stays as it is.
 */
export function cutBed(
  g: TerrainGrid,
  r: River,
  o: { readonly depth: number; readonly bank: number; readonly reach: number },
): { readonly grid: TerrainGrid; readonly distance: Float64Array } {
  const cell = (g.rect[2] - g.rect[0]) / (g.nx - 1);
  const from = pathDistance(r.path.map((p): [number, number] => [p[0], p[1]]));
  const distance = gridMap(g, from);
  const z = gridMap(g, (x, y, k) => {
    const h = g.z[k] ?? 0;
    const d = distance[k] ?? Infinity;
    const half = r.width(x, y) / 2;
    if (d > half + cell + o.reach) return h;
    const t = Math.min(1, d / (half + cell));
    const over = Math.max(0, d - half - cell);
    return Math.min(h, r.level(x, y) - 0.6 - o.depth * (1 - t * t) + o.bank * over);
  });
  return { grid: { ...g, z }, distance };
}

/** Points every `step` m along a polyline, with the unit direction there. */
function resample(
  path: River['path'],
  step: number,
): {
  readonly at: readonly [number, number];
  readonly dir: readonly [number, number];
  run: number;
}[] {
  const out: { at: [number, number]; dir: [number, number]; run: number }[] = [];
  let run = 0;
  let next = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i] ?? [0, 0], path[i + 1] ?? [0, 0]];
    const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    const dir: [number, number] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    for (; next <= run + len; next += step) {
      const t = next - run;
      out.push({ at: [a[0] + dir[0] * t, a[1] + dir[1] * t], dir, run: next });
    }
    run += len;
  }
  return out;
}

export interface SurfaceOptions {
  readonly rect: readonly [number, number, number, number];
  /** Row spacing along the river, m. */
  readonly step: number;
  /** Metres the surface stands over the level (far LODs, whose coarse ground cuts corners). */
  readonly lift: number;
  /** The ground as this LOD draws it: the surface's edges go under it. */
  readonly ground: (x: number, y: number) => number;
  /** Colour in the deep middle and in the shallows along the banks. */
  readonly deep: Vec3;
  readonly shallow: Vec3;
}

/** Where each vertex of a row sits across the river (−1..1); the outer two go under the banks. */
const ACROSS = [-1, -0.86, 0, 0.86, 1] as const;

/** The water surface, cut off flush at the tile's edge. */
export function waterSurface(r: River, o: SurfaceOptions): Mesh {
  const strip = stripRect(TERRAIN_WATER);
  const [x0, y0, x1, y1] = o.rect;
  const b = new MeshBuilder();
  const outside = (p: readonly [number, number]): boolean =>
    p[0] < x0 || p[1] < y0 || p[0] > x1 || p[1] > y1;
  const plans = resample(r.path, o.step).map((s) => {
    const half = r.width(s.at[0], s.at[1]) / 2;
    const plan = ACROSS.map((t): [number, number] => [
      s.at[0] - s.dir[1] * half * t,
      s.at[1] + s.dir[0] * half * t,
    ]);
    return { run: s.run, plan, off: plan.every(outside) };
  });
  // The rows on the tile, and the one before and after them: pulled in to the edge, those close the
  // surface flush with the cut at both ends.
  const rows = plans
    .filter(({ off }, i) => !(off && (plans[i - 1]?.off ?? true) && (plans[i + 1]?.off ?? true)))
    .map(({ run, plan }) =>
      plan.map(([px, py], i) => {
        const t = ACROSS[i] ?? 0;
        const x = Math.min(x1, Math.max(x0, px));
        const y = Math.min(y1, Math.max(y0, py));
        const top = r.level(x, y) + o.lift;
        const k = Math.min(1, Math.abs(t) * 1.1);
        const f = 0.5 + 0.5 * t;
        return b.vertex({
          p: [x, y, Math.abs(t) < 1 ? top : Math.min(top, o.ground(x, y)) - 0.5],
          n: [0, 0, 1],
          uv: [
            strip.u0 + (run / (32 * strip.metres)) * (strip.u1 - strip.u0),
            strip.v0 + (strip.v1 - strip.v0) * (STRIP_INSET + f * (1 - 2 * STRIP_INSET)),
          ],
          color: [
            o.deep[0] + (o.shallow[0] - o.deep[0]) * k,
            o.deep[1] + (o.shallow[1] - o.deep[1]) * k,
            o.deep[2] + (o.shallow[2] - o.deep[2]) * k,
          ],
        });
      }),
    );
  for (let i = 0; i + 1 < rows.length; i++) {
    const [p, q] = [rows[i] ?? [], rows[i + 1] ?? []];
    // Across runs to the left of the current: right bank first, so quads face up.
    for (let c = 0; c + 1 < p.length; c++)
      b.quad(p[c] ?? 0, q[c] ?? 0, q[c + 1] ?? 0, p[c + 1] ?? 0);
  }
  return mappedOnto(b.build(), TERRAIN_WATER);
}
