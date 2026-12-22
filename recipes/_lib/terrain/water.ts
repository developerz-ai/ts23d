// A river on a terrain tile: its bed cut into the ground and its surface laid in the bed. The
// water stands at one level from bank to bank and falls downstream, and the ground under it is cut
// below that level first, so the surface shows along its whole length at every LOD. (A ribbon
// draped over uncut ground sank under every hump between two of its rows: a chain of dark blobs.)

import {
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type TerrainGrid,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { pathDistance } from './cliff.ts';
import { gridMap, ramp } from './maps.ts';
import { TERRAIN_WATER } from './materials.ts';
import { ACROSS, type River, riverRows } from './river-rows.ts';
import { STRIP_INSET } from './strip-inset.ts';

export type { River } from './river-rows.ts';

/**
 * `g` with the river's bed cut into it: `depth` m deep at the centre line, just under the water a
 * cell past each bank, and banks no steeper than `bank` (rise over run) for half of `reach` m beyond;
 * over the other half the cut runs out into the ground. Ground already lower stays as it is.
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
    const cut = r.level(x, y) - 0.6 - o.depth * (1 - t * t) + o.bank * over;
    return cut >= h ? h : cut + (h - cut) * ramp(o.reach / 2, o.reach, over);
  });
  return { grid: { ...g, z }, distance };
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

interface Corner {
  readonly p: Vec3;
  readonly uv: Vec2;
  readonly color: Vec3;
}

/** The part of a polygon on the tile, cut off exactly at its edges. */
function onTile(poly: readonly Corner[], rect: SurfaceOptions['rect']): readonly Corner[] {
  let out = poly;
  for (const [axis, at, side] of [
    [0, rect[0], 1],
    [0, rect[2], -1],
    [1, rect[1], 1],
    [1, rect[3], -1],
  ] as const) {
    const depth = (c: Corner): number => side * (c.p[axis] - at);
    out = out.flatMap((a, i): Corner[] => {
      const b = out[(i + 1) % out.length] ?? a;
      const kept = depth(a) >= 0 ? [a] : [];
      if (depth(a) * depth(b) >= 0) return kept;
      // From the corner that stays to the one that goes, whichever triangle asks: neighbours meet.
      const [from, to] = depth(a) > 0 ? [a, b] : [b, a];
      const t = depth(from) / (depth(from) - depth(to));
      const mix = (u: number, v: number): number => u + (v - u) * t;
      const p: [number, number, number] = [
        mix(from.p[0], to.p[0]),
        mix(from.p[1], to.p[1]),
        mix(from.p[2], to.p[2]),
      ];
      p[axis] = at;
      return [
        ...kept,
        {
          p,
          uv: [mix(from.uv[0], to.uv[0]), mix(from.uv[1], to.uv[1])],
          color: [
            mix(from.color[0], to.color[0]),
            mix(from.color[1], to.color[1]),
            mix(from.color[2], to.color[2]),
          ],
        },
      ];
    });
  }
  return out;
}

/** The water surface, level from bank to bank and cut off flush at the tile's edge. */
export function waterSurface(r: River, o: SurfaceOptions): Mesh {
  const strip = stripRect(TERRAIN_WATER);
  const [x0, y0, x1, y1] = o.rect;
  const b = new MeshBuilder();
  const across = riverRows(r, o.step).map(({ at, run, plan }) => {
    const top = r.level(at[0], at[1]) + o.lift;
    return plan.map(([x, y], i): { readonly corner: Corner; id?: number } => {
      const t = ACROSS[i] ?? 0;
      const k = Math.min(1, Math.abs(t) * 1.1);
      const f = 0.5 + 0.5 * t;
      return {
        corner: {
          p: [x, y, Math.abs(t) < 1 ? top : Math.min(top, o.ground(x, y)) - 0.5],
          uv: [
            strip.u0 + (run / (32 * strip.metres)) * (strip.u1 - strip.u0),
            strip.v0 + (strip.v1 - strip.v0) * (STRIP_INSET + f * (1 - 2 * STRIP_INSET)),
          ],
          color: [
            o.deep[0] + (o.shallow[0] - o.deep[0]) * k,
            o.deep[1] + (o.shallow[1] - o.deep[1]) * k,
            o.deep[2] + (o.shallow[2] - o.deep[2]) * k,
          ],
        },
      };
    });
  });
  const vertex = (c: Corner): number => b.vertex({ ...c, n: [0, 0, 1] });
  const inside = ({ p }: Corner): boolean => p[0] >= x0 && p[1] >= y0 && p[0] <= x1 && p[1] <= y1;
  for (let i = 0; i + 1 < across.length; i++) {
    const [p, q] = [across[i] ?? [], across[i + 1] ?? []];
    // Across runs to the left of the current: right bank first, so faces look up.
    for (let c = 0; c + 1 < p.length; c++) {
      const [s, t, u, v] = [p[c], q[c], q[c + 1], p[c + 1]];
      if (!s || !t || !u || !v) continue;
      for (const tri of [
        [s, t, u],
        [s, u, v],
      ]) {
        const whole = tri.every((k) => inside(k.corner));
        const ids = whole
          ? tri.map((k) => {
              k.id ??= vertex(k.corner);
              return k.id;
            })
          : onTile(
              tri.map((k) => k.corner),
              o.rect,
            ).map(vertex);
        for (let e = 1; e + 1 < ids.length; e++) b.tri(ids[0] ?? 0, ids[e] ?? 0, ids[e + 1] ?? 0);
      }
    }
  }
  return mappedOnto(b.build(), TERRAIN_WATER);
}

/** Where across the river (−1..1) a V of the water's strip lies: |1| is an edge tucked into a bank. */
export function acrossRiver(v: number): number {
  const { v0, v1 } = stripRect(TERRAIN_WATER);
  return (2 * ((v - v0) / (v1 - v0) - STRIP_INSET)) / (1 - 2 * STRIP_INSET) - 1;
}
