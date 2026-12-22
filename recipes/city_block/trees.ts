// The block's street trees: where they stand (`plantTrees`: both kerbs of every mapped street and the
// sidewalks along the slab's rim, clear of walls and carriageways) and the trees themselves: three
// London planes and three honey locusts from ../_lib/trees/street.ts, each grown once per LOD and
// placed many times with its own turn, size and green. New York's two commonest street trees.

import {
  type BuildContext,
  dmath,
  type InstanceTransform,
  type Mesh,
  merge,
  place,
  type Rng,
  ROAD_WIDTH,
  type Vec2,
} from '@developerz.ai/ts23d';
import type { OsmRoad } from '@developerz.ai/ts23d/data';
import { STREET_SIZE, type StreetSpecies, streetTree } from '../_lib/trees/street.ts';
import { distToLine, inPoly } from './edges.ts';

export interface TreeSite {
  readonly rings: readonly (readonly Vec2[])[];
  /** Slab: x0, y0, x1, y1. */
  readonly extent: readonly [number, number, number, number];
  readonly roads: readonly OsmRoad[];
}

/** Species of each grown variant: neighbours along a kerb rarely share one. */
export const VARIANTS: readonly StreetSpecies[] = [
  'plane',
  'locust',
  'plane',
  'locust',
  'plane',
  'locust',
];
/** Crowns may lean this far over the slab's rim, metres. */
const OVERHANG = 0.9;

export interface PlantedTree {
  readonly variant: number;
  readonly at: Required<InstanceTransform>;
  /** Brightness of its leaves, about 1. */
  readonly green: number;
}

/** Every tree on the block. Draws no dice that depend on the LOD: a tree is the same one at each. */
export function plantTrees(s: TreeSite, rng: Rng): PlantedTree[] {
  const [x0, y0, x1, y1] = s.extent;
  const spots: Vec2[] = [];
  for (const r of s.roads) {
    const width = ROAD_WIDTH[r.highway];
    if (!width) continue;
    for (let i = 0; i + 1 < r.line.length; i++) {
      const a = r.line[i] ?? [0, 0];
      const b = r.line[i + 1] ?? a;
      const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uy] = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
      for (let t = 4; t < len; t += 8)
        for (const side of [-1, 1]) {
          const off = side * (width / 2 + 1.1);
          spots.push([a[0] + ux * t - uy * off, a[1] + uy * t + ux * off]);
        }
    }
  }
  const rim = 1.35;
  for (let t = x0 + 6; t < x1 - 4; t += 10) spots.push([t, y0 + rim], [t, y1 - rim]);
  for (let t = y0 + 6; t < y1 - 4; t += 10) spots.push([x0 + rim, t], [x1 - rim, t]);
  const walls = s.rings.map((g) => (g[0] ? [...g, g[0]] : g));
  const out: PlantedTree[] = [];
  for (const p of spots) {
    const edge = Math.min(p[0] - x0, x1 - p[0], p[1] - y0, y1 - p[1]);
    if (edge < rim - 1e-6 || s.rings.some((g) => inPoly(p, g))) continue;
    const wall = Math.min(...walls.map((g) => distToLine(p, g)));
    if (wall < 2.3) continue;
    const inRoad = s.roads.some(
      (o) => distToLine(p, o.line) < (ROAD_WIDTH[o.highway] ?? 0) / 2 + 0.6,
    );
    // Two mapped streets that meet offer the same corner twice.
    const crowded = out.some((o) => dmath.hypot(o.at.at[0] - p[0], o.at.at[1] - p[1]) < 5);
    if (inRoad || crowded) continue;
    const radius = Math.min(rng.range(2.6, 3.8), wall - 0.2, edge + OVERHANG);
    const wide = radius / STREET_SIZE.radius;
    // A tree squeezed by its walls grows up instead of out.
    const tall = (rng.range(7.6, 10.6) / STREET_SIZE.height) * (wide < 0.8 ? 0.92 : 1);
    out.push({
      variant: rng.int(0, VARIANTS.length - 1),
      at: { at: [p[0], p[1], 0], yaw: rng.range(0, 2 * Math.PI), scale: [wide, wide, tall] },
      green: rng.range(0.84, 1),
    });
  }
  return out;
}

const tinted = (m: Mesh, k: number): Mesh => ({ ...m, colors: m.colors.map((c) => c * k) });

export function trees(ctx: BuildContext, s: TreeSite): void {
  const planted = plantTrees(s, ctx.rng.fork('trees'));
  if (planted.length === 0) return;
  const grown = VARIANTS.map((species, k) =>
    streetTree(species, ctx.lod, ctx.rng.fork(`street_tree_${k}`)),
  );
  const all = (pick: 'wood' | 'leaves'): Mesh =>
    merge(
      planted.flatMap((t) => {
        const m = grown[t.variant]?.[pick];
        return m ? [place(pick === 'leaves' ? tinted(m, t.green) : m, t.at)] : [];
      }),
    );
  ctx.part('trees', all('wood'));
  ctx.part('tree_leaves', all('leaves'), {
    surface: 'cutout',
    connect: { as: 'rest', to: 'trees', why: 'leaf sprays grow from a point on a twig' },
  });
}
