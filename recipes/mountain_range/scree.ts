// Scree fans. Where a gully leaves the wall for gentler ground it drops what it carries, and the stones lie in
// a pale cone with its tip in the gully, too fresh for grass and too restless for trees. (The apron the cliffs
// shed, field.ts, lies thin along the whole foot of a wall, and forest and meadow hid it.)

import { dmath, type TerrainGrid } from '@developerz.ai/ts23d';
import { boxBlur, cellSize, ramp } from '../_lib/terrain/maps.ts';

/** One fan: its tip, its way downhill (unit, plan) and its length, m. */
export interface Fan {
  readonly x: number;
  readonly y: number;
  readonly way: readonly [number, number];
  readonly long: number;
}

/** Half the angle a fan opens at, radians: real ones open 40 to 60 degrees. */
const HALF = 0.36;
/** How far apart two tips stand at least, m. */
const APART = 150;
/** The most a tile carries: with one under every gully the forest was gone. */
const MOST = 26;

export interface FanInput {
  readonly grid: TerrainGrid;
  /** Rise over run at every point. */
  readonly slope: Float64Array;
  /** Water share of every point, 0 on a crest … 1 where a whole valley drains. */
  readonly wet: Float64Array;
  /** Plan distance to the river, m: it carries off what reaches it. */
  readonly river: Float64Array;
}

/** The fans of a tile, the busiest gully first. */
export function fansOf(o: FanInput): Fan[] {
  const { grid: g, slope, wet, river } = o;
  const { nx, ny } = g;
  const [sx, sy] = cellSize(g);
  const [x0, y0] = g.rect;
  const soft = boxBlur(g.z, nx, ny, 3);
  const at = (i: number, j: number): number =>
    Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i));
  const tips: { fan: Fan; flow: number }[] = [];
  for (let j = 4; j < ny - 4; j++)
    for (let i = 4; i < nx - 4; i++) {
      const k = at(i, j);
      const flow = wet[k] ?? 0;
      // A gully, not a crest and not the torrent of a whole side valley.
      if (flow < 0.3 || flow > 0.62 || (river[k] ?? 0) < 60) continue;
      const dx = ((soft[at(i + 4, j)] ?? 0) - (soft[at(i - 4, j)] ?? 0)) / (8 * sx);
      const dy = ((soft[at(i, j + 4)] ?? 0) - (soft[at(i, j - 4)] ?? 0)) / (8 * sy);
      const fall = dmath.hypot(dx, dy);
      if (fall < 0.3) continue;
      const way = [-dx / fall, -dy / fall] as const;
      const near = (m: number): number =>
        slope[at(i + Math.round((way[0] * m) / sx), j + Math.round((way[1] * m) / sy))] ?? 0;
      // The wall behind it, the gentler ground before it.
      if (near(-45) < 0.95 || near(35) > 0.75 || near(70) > 0.7) continue;
      const long = 80 + 105 * ramp(0.3, 0.55, flow);
      tips.push({ fan: { x: x0 + i * sx, y: y0 + j * sy, way, long }, flow });
    }
  tips.sort((a, b) => b.flow - a.flow || a.fan.x - b.fan.x || a.fan.y - b.fan.y);
  const out: Fan[] = [];
  for (const { fan } of tips)
    if (out.length < MOST && out.every((f) => dmath.hypot(f.x - fan.x, f.y - fan.y) > APART))
      out.push(fan);
  return out;
}

/** How much of the ground the fans cover at every point, 0..1: full at the tip, thinning to scattered
 *  stones at the foot. `ragged` (−1..1) frays the edge. */
export function screeFans(
  o: FanInput,
  ragged: (x: number, y: number) => number,
  fans = fansOf(o),
): Float64Array {
  const { grid: g, slope } = o;
  const { nx, ny } = g;
  const [sx, sy] = cellSize(g);
  const [x0, y0] = g.rect;
  const out = new Float64Array(nx * ny);
  for (const f of fans) {
    const reach = f.long * 1.3;
    const [i0, i1] = [Math.floor((f.x - x0 - reach) / sx), Math.ceil((f.x - x0 + reach) / sx)];
    const [j0, j1] = [Math.floor((f.y - y0 - reach) / sy), Math.ceil((f.y - y0 + reach) / sy)];
    for (let j = Math.max(0, j0); j <= Math.min(ny - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
        const [x, y] = [x0 + i * sx, y0 + j * sy];
        const [dx, dy] = [x - f.x, y - f.y];
        const along = dx * f.way[0] + dy * f.way[1] + 14;
        if (along <= 0) continue;
        const across = Math.abs(dx * f.way[1] - dy * f.way[0]);
        const fray = ragged(x, y);
        const side = across / (5 + along * dmath.tan(HALF)) + 0.25 * fray;
        const down = along / f.long + 0.3 * fray;
        const k = j * nx + i;
        const lies = 1 - ramp(0.95, 1.2, slope[k] ?? 0);
        const w = (1 - ramp(0.7, 1.05, side)) * (1 - ramp(0.55, 1.1, down)) * lies;
        out[k] = Math.max(out[k] ?? 0, w);
      }
  }
  return out;
}
