// The cut sides of a terrain tile, as a geologist's block diagram: soil on top, loose fill under
// the valley floor, then rock units that dip and fold across the block. Each unit is its own strip
// of wall with its own colour, so a contact is a clean line at any distance, and its texture runs
// at true scale from its own base, so the beds follow the fold. (One texture row stretched over
// the whole 1,000 m wall was a blurred brown band: varnished wood.)
//
// The wall's top is the surface's own border row to the bit at every LOD. Below the soil the wall
// needs only one column in `stride`: contacts bend over hundreds of metres.

import {
  type CustomStripId,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { TERRAIN_BEDS, TERRAIN_MASSIVE, TERRAIN_TILL, WALL_ROW } from './materials.ts';
import { STRIP_INSET } from './strip-inset.ts';

/** One rock unit of the stack. */
export interface Unit {
  readonly thickness: number;
  readonly color: Vec3;
  /** Layered rock, or massive rock with joints only. Default 'beds'. */
  readonly rock?: 'beds' | 'massive';
  /** Steepest slope (rise over run) it stands at: cliffs over 1.2, ledges under 0.8. */
  readonly stand: number;
}

export interface Geology {
  /** Bottom of the block, m. */
  readonly base: number;
  /** Rock units from the bottom up; the stack repeats if the block stands taller. */
  readonly units: readonly [Unit, ...Unit[]];
  /** Height of the stack's foot at (x, y), m: dip, folds and faults, all units together. */
  readonly foot: (x: number, y: number) => number;
  /** Soil thickness at (x, y) on ground of rise-over-run `slope`, m (0 on bare rock). */
  readonly soil: (x: number, y: number, slope: number) => number;
  readonly soilColor: Vec3;
  /** Height of bedrock under loose fill at (x, y), m; Infinity where there is no fill. */
  readonly bedrock: (x: number, y: number) => number;
  readonly fillColor: Vec3;
}

/** The usable part of one wall-texture row, m (its padded edge rows left out). */
export const WALL_SPAN = WALL_ROW * (1 - 2 * STRIP_INSET);

/** A thicker unit is drawn as equal courses that each fit one texture row (far, as one course). */
function courses(units: readonly Unit[], far: boolean): Unit[] {
  return units.flatMap((u) => {
    const n = far ? 1 : Math.ceil(u.thickness / WALL_SPAN);
    return Array.from({ length: n }, () => ({ ...u, thickness: u.thickness / n }));
  });
}

/** The unit that crops out `up` metres over the foot of a repeating stack. */
export function unitAt(units: readonly [Unit, ...Unit[]], up: number): Unit {
  const total = units.reduce((s, u) => s + u.thickness, 0);
  let h = up - Math.floor(up / total) * total;
  for (const u of units) {
    if (h < u.thickness) return u;
    h -= u.thickness;
  }
  return units[0];
}

/** Fold-free hash 0..1 of two small integers, for the course's place in the texture. */
const pick = (a: number, b: number): number => {
  let h = Math.imul(a + 11, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** One wall column: its plan position, distance along the wall, and heights top to bottom. */
interface Column {
  readonly at: readonly [number, number];
  readonly run: number;
  /** Bottom of the soil, then of the fill, m. */
  readonly soil: number;
  readonly rock: number;
  readonly foot: number;
}

/**
 * The surface with its cut sides. `surface` is a `heightfield` mesh without a skirt (its first
 * (cx + 1)(cy + 1) vertices are the grid, row-major) standing above `g.base` all round. `dress` works
 * on the surface alone, once the walls have read its border.
 */
export function cutBlock(
  surface: Mesh,
  cells: readonly [number, number],
  g: Geology,
  o: { readonly stride: number; readonly far?: boolean; readonly dress?: (m: Mesh) => Mesh },
): Mesh {
  const { stride } = o;
  const [cx, cy] = cells;
  const row = cx + 1;
  if (surface.positions.length < row * (cy + 1) * 3)
    throw new RangeError(
      `cutBlock: the surface has ${surface.positions.length / 3} vertices, fewer than its ` +
        `${row} × ${cy + 1} grid; pass the heightfield built with these cells`,
    );
  if (cx % stride !== 0 || cy % stride !== 0)
    throw new RangeError(`cutBlock: stride ${stride} does not divide the ${cx} × ${cy} cells`);
  const at = (i: number, j: number): number => j * row + i;
  // Counter-clockwise seen from above (outside on the right): south, east, north, west.
  const sides: readonly (readonly [number[], Vec3])[] = [
    [Array.from({ length: row }, (_, i) => at(i, 0)), [0, -1, 0]],
    [Array.from({ length: cy + 1 }, (_, j) => at(cx, j)), [1, 0, 0]],
    [Array.from({ length: row }, (_, i) => at(cx - i, cy)), [0, 1, 0]],
    [Array.from({ length: cy + 1 }, (_, j) => at(0, cy - j)), [-1, 0, 0]],
  ];
  const stack = courses(g.units, o.far ?? false);
  const walls = sides.map(([ids, n], side) => wall(surface, ids, n, side, g, stack, stride));
  return merge([o.dress?.(surface) ?? surface, ...walls.flat()]);
}

function wall(
  surface: Mesh,
  ids: readonly number[],
  n: Vec3,
  side: number,
  g: Geology,
  stack: readonly Unit[],
  stride: number,
): Mesh[] {
  const P = surface.positions;
  const top = ids.map((k): Vec3 => [P[k * 3] ?? 0, P[k * 3 + 1] ?? 0, P[k * 3 + 2] ?? 0]);
  const low = top.find((p) => p[2] <= g.base);
  if (low)
    throw new RangeError(
      `cutBlock: border point (${low[0]}, ${low[1]}) at z ${low[2]} is not above the base ` +
        `${g.base}; lower the base under the tile's lowest edge point`,
    );
  const step = dmath.hypot(
    (top[1]?.[0] ?? 0) - (top[0]?.[0] ?? 0),
    (top[1]?.[1] ?? 0) - (top[0]?.[1] ?? 0),
  );
  const under = soilFloor(top, step, g, stride);
  const columns = under.map((soil, c): Column => {
    const [x, y] = top[c * stride] ?? [0, 0, 0];
    return {
      at: [x, y],
      run: c * stride * step,
      soil,
      rock: Math.max(g.base, Math.min(soil, g.bedrock(x, y))),
      foot: g.foot(x, y),
    };
  });
  const fillRow = Math.max(WALL_SPAN, ...columns.map((c) => c.soil - c.rock));
  const out: Mesh[] = [];
  out.push(soilRow(top, columns, n, side, g, stride, step));
  out.push(
    course(columns, n, TERRAIN_TILL, g.fillColor, [0, fillRow], side, (c) => [
      c.rock,
      c.soil,
      c.rock,
    ]),
  );
  // Rock courses from the lowest that shows to the highest under any column.
  const total = stack.reduce((s, u) => s + u.thickness, 0);
  const least = Math.min(...columns.map((c) => g.base - c.foot));
  const most = Math.max(...columns.map((c) => c.rock - c.foot));
  let h = Math.floor(least / total) * total;
  for (let k = 0; h < most; k++) {
    const u = stack[k % stack.length];
    if (!u) break;
    const [h0, h1] = [h, h + u.thickness];
    h = h1;
    if (h1 <= least) continue;
    const row = Math.max(WALL_SPAN, u.thickness);
    out.push(
      course(
        columns,
        n,
        u.rock === 'massive' ? TERRAIN_MASSIVE : TERRAIN_BEDS,
        u.color,
        [(1 - u.thickness / row) * pick(k, 3), row],
        k * 5 + side,
        (c) => {
          const clip = (z: number): number => Math.min(c.rock, Math.max(g.base, z));
          return [clip(c.foot + h0), clip(c.foot + h1), c.foot + h0];
        },
      ),
    );
  }
  return out.filter((m) => m.indices.length > 0);
}

/**
 * Bottom of the soil at every `stride`-th border point. Straight between those columns, it is let
 * down wherever it would come out above the soil's floor at a border point in between.
 */
function soilFloor(top: readonly Vec3[], step: number, g: Geology, stride: number): number[] {
  const floor = top.map((q, i) => {
    const [a, b] = [top[i - 1] ?? q, top[i + 1] ?? q];
    return q[2] - g.soil(q[0], q[1], Math.abs(b[2] - a[2]) / (2 * step));
  });
  const out = floor.filter((_, i) => i % stride === 0);
  for (let c = 0; c + 1 < out.length; c++) {
    let over = 0;
    for (let i = 1; i < stride; i++) {
      const line = (out[c] ?? 0) + (((out[c + 1] ?? 0) - (out[c] ?? 0)) * i) / stride;
      over = Math.max(over, line - (floor[c * stride + i] ?? line));
    }
    out[c] = (out[c] ?? 0) - over;
    out[c + 1] = (out[c + 1] ?? 0) - over;
  }
  return out.map((z) => Math.max(g.base, z));
}

/** Where a course sits in its texture row (0..1 up) and the metres the row stands for. */
type Row = readonly [number, number];

/** U and V on a wall strip for a point `along` the wall and `up` metres over its course's base. */
function wallUv(strip: CustomStripId, along: number, up: number, [v0, metres]: Row): Vec2 {
  const r = stripRect(strip);
  const f = Math.min(1, Math.max(0, v0 + up / metres));
  return [
    r.u0 + (along / 1280) * (r.u1 - r.u0),
    r.v0 + (r.v1 - r.v0) * (STRIP_INSET + f * (1 - 2 * STRIP_INSET)),
  ];
}

/** Darker toward the foot of the block: daylight reaches less of a deep cut. */
const depthTone = (z: number, base: number, top: number): number =>
  0.72 + 0.28 * Math.min(1, Math.max(0, (z - base) / Math.max(1, top - base)));

/** One strip of wall between two heights per column (`span`: low, high, where its texture starts). */
function course(
  columns: readonly Column[],
  n: Vec3,
  strip: CustomStripId,
  color: Vec3,
  row: Row,
  salt: number,
  span: (c: Column) => readonly [number, number, number],
): Mesh {
  const b = new MeshBuilder();
  const shift = 1280 * pick(salt, 17);
  const ends = columns.map((c) => {
    const [lo, hi, from] = span(c);
    const vertex = (z: number): number => {
      const k = depthTone(z, 0, 500);
      return b.vertex({
        p: [c.at[0], c.at[1], z],
        n,
        uv: wallUv(strip, c.run + shift, z - from, row),
        color: [color[0] * k, color[1] * k, color[2] * k],
      });
    };
    return { lo, hi, a: vertex(lo), b: vertex(hi) };
  });
  const MIN = 0.01;
  for (let i = 0; i + 1 < ends.length; i++) {
    const [p, q] = [ends[i], ends[i + 1]];
    if (!p || !q) continue;
    const [left, right] = [p.hi - p.lo > MIN, q.hi - q.lo > MIN];
    if (right) b.tri(p.a, q.a, q.b);
    if (left) b.tri(p.a, right ? q.b : q.a, p.b);
  }
  return mappedOnto(b.build(), strip);
}

/** The soil: the full-resolution border row above, one column in `stride` below. */
function soilRow(
  top: readonly Vec3[],
  columns: readonly Column[],
  n: Vec3,
  side: number,
  g: Geology,
  stride: number,
  step: number,
): Mesh {
  const b = new MeshBuilder();
  const shift = 1280 * pick(side, 29);
  const vertex = (p: Vec3, run: number, up: number, k: number): number =>
    b.vertex({
      p,
      n,
      uv: wallUv(TERRAIN_TILL, run + shift, up, [0.1, WALL_SPAN]),
      color: [g.soilColor[0] * k, g.soilColor[1] * k, g.soilColor[2] * k],
    });
  // Humus dark at the grass roots, paler subsoil below.
  const upper = top.map((p, i) => vertex(p, i * step, 30, 0.7));
  const lower = columns.map((c) => vertex([c.at[0], c.at[1], c.soil], c.run, 0, 1.15));
  for (let c = 0; c + 1 < lower.length; c++) {
    const [la, lb] = [lower[c] ?? 0, lower[c + 1] ?? 0];
    const half = c * stride + Math.floor(stride / 2);
    for (let i = c * stride; i < (c + 1) * stride; i++)
      b.tri(i < half ? la : lb, upper[i + 1] ?? 0, upper[i] ?? 0);
    b.tri(la, lb, upper[half] ?? 0);
  }
  return mappedOnto(b.build(), TERRAIN_TILL);
}
