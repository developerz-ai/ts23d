// The beds of the rock on the far tile. A far vertex stands for sixty metres of ground, and a red bed
// forty metres thick crops out as a line half as wide: averaged, it went into the pale rock on both
// sides of it, and the mountain was one grey. Two things bring the beds back without a triangle more:
// the bed one knows the rock by has the vertices beside it moved onto it, in plan, so that it runs from
// vertex to vertex; and any other vertex takes the colour of the one bed that tells its ground apart, as
// snow does (_lib/terrain/maps.ts), not the mean of all.

import { dmath, type Mesh, type TerrainGrid, type Vec3 } from '@developerz.ai/ts23d';
import { cellSize } from '../_lib/terrain/maps.ts';
import type { Geology } from '../_lib/terrain/strata.ts';
import { weathered } from './cover.ts';

/** Share of the rock round a vertex that a bed needs to give it its colour. */
const ENOUGH = 0.4;
/** Beds up to this thick, m, are lines on a far slope. */
const THIN = 70;
/** How far a vertex may be moved, in mesh cells: two neighbours cannot fold the triangle between them. */
const REACH = 0.34;
/** How far off, in cells, the line is still looked for: from there a vertex goes as near as it may, and
 * takes half the colour, or the line would have gaps. */
const LOOK = 0.6;
const RINGS = 8;
/** Rock this bare can carry a line. */
const BARE = 0.5;

export interface FarBeds {
  readonly grid: TerrainGrid;
  readonly geology: Geology;
  /** Share of each grid point where the rock lies bare, and where it is wood, 0..1. */
  readonly bare: Float64Array;
  readonly forest: Float64Array;
  readonly height: (x: number, y: number) => number;
  /** Mesh cells along each side. */
  readonly cells: number;
}

/** How much two rocks differ to the eye: in hue, and in how light they are. */
const apart = (a: Vec3, b: Vec3): number =>
  2 * Math.abs(a[0] / a[1] - b[0] / b[1]) + Math.abs(dmath.log(a[1] / b[1]));

/** The thin bed that stands out most from the rock both under and over it, or −1 where all are thick. */
export function markerBed(units: Geology['units']): number {
  const n = units.length;
  let [marker, most] = [-1, 0];
  units.forEach((u, k) => {
    const [under, over] = [units[(k + n - 1) % n] ?? u, units[(k + 1) % n] ?? u];
    const stands = Math.min(apart(u.color, under.color), apart(u.color, over.color));
    if (u.thickness <= THIN && stands > most) [marker, most] = [k, stands];
  });
  return marker;
}

/** `surface`, the far heightfield of `o.cells`² cells, with the beds that crop out in it. Its border row
 * stays where it is: the walls stand on it. */
export function farBeds(surface: Mesh, o: FarBeds): Mesh {
  const { grid: g, cells } = o;
  const [sx, sy] = cellSize(g);
  const { units, foot } = o.geology;
  const total = units.reduce((s, u) => s + u.thickness, 0);
  const colours = units.map((u) => weathered(u.color));
  const marker = markerBed(units);
  const unlike = (a: readonly number[], b: readonly number[]): number =>
    a.reduce((s, v, c) => s + Math.abs(v - (b[c] ?? 0)), 0);
  /** The bed at a point, and how far it is from that bed's middle, in its thickness. */
  const bedAt = (
    x: number,
    y: number,
    z: number,
  ): { readonly bed: number; readonly off: number } => {
    const up = z - foot(x, y);
    let h = up - Math.floor(up / total) * total;
    for (const [bed, u] of units.entries()) {
      if (h < u.thickness) return { bed, off: Math.abs(h / u.thickness - 0.5) };
      h -= u.thickness;
    }
    return { bed: 0, off: 0.5 };
  };
  const cell = (g.rect[2] - g.rect[0]) / cells;
  const radius = Math.floor(cell / sx / 2);
  /** What of a map lies within `r` grid points of a place. */
  const round = (x: number, y: number, r: number, f: (k: number) => void): void => {
    const [ci, cj] = [Math.round((x - g.rect[0]) / sx), Math.round((y - g.rect[1]) / sy)];
    for (let j = Math.max(0, cj - r); j <= Math.min(g.ny - 1, cj + r); j++)
      for (let i = Math.max(0, ci - r); i <= Math.min(g.nx - 1, ci + r); i++) f(j * g.nx + i);
  };
  const pointBed = Int16Array.from(
    { length: g.nx * g.ny },
    (_, k) =>
      bedAt(g.rect[0] + (k % g.nx) * sx, g.rect[1] + Math.floor(k / g.nx) * sy, g.z[k] ?? 0).bed,
  );
  /** The nearest place in reach, m, where the marker bed crops out, near its middle. */
  const lineBy = (
    x: number,
    y: number,
    reach: number,
  ): { readonly x: number; readonly y: number; readonly far: number } | undefined => {
    for (let ring = 0; ring <= (reach > 0 ? RINGS : 0); ring++)
      for (let a = 0; a < (ring === 0 ? 1 : 16); a++) {
        const far = (ring / RINGS) * reach;
        const px = x + far * dmath.cos((a * Math.PI) / 8);
        const py = y + far * dmath.sin((a * Math.PI) / 8);
        const { bed, off } = bedAt(px, py, o.height(px, py));
        if (bed === marker && off < 0.25) return { x: px, y: py, far };
      }
    return undefined;
  };

  const positions = Float32Array.from(surface.positions);
  const colors = Float32Array.from(surface.colors);
  for (let v = 0; v < (cells + 1) * (cells + 1); v++) {
    const [x, y] = [positions[v * 3] ?? 0, positions[v * 3 + 1] ?? 0];
    const shares = units.map(() => 0);
    let [rock, all] = [0, 0];
    round(x, y, radius, (k) => {
      const w = o.bare[k] ?? 0;
      const bed = pointBed[k] ?? 0;
      shares[bed] = (shares[bed] ?? 0) + w;
      rock += w;
      all++;
    });
    if (rock < 1e-6) continue;
    const mean = [0, 1, 2].map((c) =>
      shares.reduce((s, w, u) => s + ((colours[u]?.[c] ?? 0) * w) / rock, 0),
    );
    const [i, j] = [v % (cells + 1), Math.floor(v / (cells + 1))];
    const inside = i > 0 && j > 0 && i < cells && j < cells;
    // Where wood stands the ground must stay as the canopy was laid on it.
    let wood = 0;
    round(x, y, 3 * radius, (k) => {
      wood = Math.max(wood, o.forest[k] ?? 0);
    });
    const free = inside && wood < 0.4;
    const line = rock > BARE * all ? lineBy(x, y, free ? LOOK * cell : 0) : undefined;
    let bed: readonly number[] = mean;
    if (line) {
      const go = Math.min(1, (REACH * cell) / Math.max(1e-6, line.far));
      const [px, py] = [x + (line.x - x) * go, y + (line.y - y) * go];
      positions[v * 3] = px;
      positions[v * 3 + 1] = py;
      if (free) positions[v * 3 + 2] = o.height(px, py);
      const full = go === 1 ? 1 : 0.5;
      bed = mean.map((m, c) => m + ((colours[marker]?.[c] ?? m) - m) * full);
    } else {
      let stands = 0;
      shares.forEach((w, u) => {
        const colour = colours[u];
        if (!colour || w < ENOUGH * rock || unlike(colour, mean) <= stands) return;
        [bed, stands] = [colour, unlike(colour, mean)];
      });
    }
    for (let c = 0; c < 3; c++)
      colors[v * 3 + c] = Math.min(
        1,
        Math.max(0, (colors[v * 3 + c] ?? 0) + (((bed[c] ?? 0) - (mean[c] ?? 0)) * rock) / all),
      );
  }
  return { ...surface, positions, colors };
}
