// The plan of a far canopy (canopy.ts): a triangular lattice over the tile, cut to where the ground is wood
// and to the banks of the river that runs through it.

import { createRng, dmath, type Rng, type TerrainGrid, type Vec3 } from '@developerz.ai/ts23d';

export interface CanopyOptions {
  readonly grid: TerrainGrid;
  /** The ground as this LOD draws it, and how much of it is wood (0..1), at (x, y). */
  readonly ground: (x: number, y: number) => number;
  readonly forest: (x: number, y: number) => number;
  /** Metres from (x, y) to the nearest bank of a river, which the wood leaves in sight. */
  readonly banks?: (x: number, y: number) => number;
  /** Most triangles it may take. */
  readonly triangles: number;
  /** Lowest and highest crowns over the ground, m. */
  readonly tall: readonly [number, number];
  readonly color: Vec3;
  readonly rng: Rng;
}

/** Wood where more than this share of the ground round a point is wooded. */
export const WOOD = 0.42;
/** Fewer triangles than this on their own are a copse nobody would miss, and read as litter. */
const COPSE = 5;

/** Height of the crowns at a wood's edge, as a share of the lowest inside it. */
export const LOW = 0.6;
/** How far a wood keeps from a bank, in heights of its edge: the water shows over it from an eye half as
 * high as it is far. */
const SIGHT = 2;
const keepsOff = (o: CanopyOptions): number => SIGHT * LOW * o.tall[0];

export interface Node {
  readonly x: number;
  readonly y: number;
  /** Over 0 inside the forest, up to 0 outside: the wooded share round it less `WOOD`, or less than that
   * near a bank it has to keep off. */
  readonly wood: number;
  readonly id: string;
  /** Crown height over the ground, m, and tone. */
  tall: number;
  readonly tone: number;
}
export type Tri = readonly [Node, Node, Node];

/** A triangular lattice of jittered nodes over the tile, `pitch` metres apart, reaching its edges. */
export function lattice(o: CanopyOptions, pitch: number, seed: number): Node[][] {
  const [x0, y0, x1, y1] = o.grid.rect;
  const rows = Math.ceil((y1 - y0) / (pitch * 0.866));
  const cols = Math.ceil((x1 - x0) / pitch) + 1;
  const share = (x: number, y: number): number => {
    let sum = o.forest(x, y);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      sum += o.forest(
        Math.min(x1, Math.max(x0, x + 0.3 * pitch * dmath.cos(a))),
        Math.min(y1, Math.max(y0, y + 0.3 * pitch * dmath.sin(a))),
      );
    }
    return sum / 7;
  };
  return Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i): Node => {
      const r = createRng(seed + j * 4099 + i);
      const inside = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
      const y = y0 + ((y1 - y0) * j) / rows;
      const x = x0 + pitch * (i - (j % 2 ? 0.5 : 0));
      const px = inside(x + r.range(-0.2, 0.2) * pitch, x0, x1);
      const py = j === 0 || j === rows ? y : y + r.range(-0.18, 0.18) * pitch;
      return {
        x: px,
        y: py,
        wood: Math.min(
          share(px, py) - WOOD,
          o.banks ? (o.banks(px, py) - keepsOff(o)) / pitch : Infinity,
        ),
        id: `${i},${j}`,
        tall: r.range(o.tall[0], o.tall[1]),
        tone: r.range(0.86, 1.14),
      };
    }),
  );
}

/** The lattice's triangles cut to the wood: its edge runs where the share crosses `WOOD`. */
export function woods(nodes: readonly (readonly Node[])[], low: number): Tri[] {
  const cuts = new Map<string, Node>();
  const cut = (a: Node, b: Node): Node => {
    const id = [a.id, b.id].sort().join('|');
    const known = cuts.get(id);
    if (known) return known;
    // Clear of either node, or the edge would be drawn in slivers.
    const t = Math.min(0.85, Math.max(0.15, a.wood / (a.wood - b.wood)));
    const node: Node = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      wood: 0,
      id,
      tall: low,
      tone: 0.8,
    };
    cuts.set(id, node);
    return node;
  };
  const out: Tri[] = [];
  const add = (corners: Tri): void => {
    const poly = corners.flatMap((a, k): Node[] => {
      const b = corners[(k + 1) % 3] ?? a;
      const own = a.wood > 0 ? [a] : [];
      if (a.wood > 0 === b.wood > 0) return own;
      // The same cut whichever way round the edge is walked.
      return [...own, a.wood > 0 ? cut(a, b) : cut(b, a)];
    });
    for (let k = 1; k + 1 < poly.length; k++) {
      const [a, b, c] = [poly[0], poly[k], poly[k + 1]];
      if (!a || !b || !c) continue;
      // Nodes pressed against the tile's edge leave triangles of no width.
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 1) out.push([a, b, c]);
    }
  };
  for (let j = 0; j + 1 < nodes.length; j++) {
    const [low0, high] = [nodes[j] ?? [], nodes[j + 1] ?? []];
    for (let i = 0; i + 1 < low0.length; i++) {
      const [a, b, c, d] = [low0[i], low0[i + 1], high[i], high[i + 1]];
      if (!a || !b || !c || !d) continue;
      // Odd rows stand half a pitch back, so the diagonal changes sides from row to row.
      if (j % 2) {
        add([a, b, c]);
        add([b, d, c]);
      } else {
        add([a, d, c]);
        add([a, b, d]);
      }
    }
  }
  return out;
}

/** The triangles in pieces of at least `COPSE`, joined over shared corners. */
export function copsesDropped(tris: readonly Tri[]): Tri[] {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    return r;
  };
  for (const [a, b, c] of tris) {
    root.set(find(b.id), find(a.id));
    root.set(find(c.id), find(a.id));
  }
  const size = new Map<string, number>();
  for (const [a] of tris) size.set(find(a.id), (size.get(find(a.id)) ?? 0) + 1);
  return tris.filter(([a]) => (size.get(find(a.id)) ?? 0) >= COPSE);
}

/** Edges of one triangle only, as they run round the canopy. */
export function border(tris: readonly Tri[]): (readonly [Node, Node])[] {
  const seen = new Map<string, readonly [Node, Node] | undefined>();
  for (const t of tris)
    t.forEach((a, k) => {
      const b = t[(k + 1) % 3] ?? a;
      const key = [a.id, b.id].sort().join('/');
      seen.set(key, seen.has(key) ? undefined : [a, b]);
    });
  return [...seen.values()].flatMap((e) => (e ? [e] : []));
}

/** Passes of rounding along a wood's edge, and how far each takes a corner towards its neighbours. */
const ROUNDS = 3;
const ROUNDER = 0.5;

/** The wood with its edge rounded: cut out of a lattice of sixty metres, it ran in steps. A corner stays
 * where it is on the tile's own edge, beside water, and where moving it would fold a triangle. */
export function rounded(o: CanopyOptions, tris: readonly Tri[]): Tri[] {
  const [x0, y0, x1, y1] = o.grid.rect;
  const beside = new Map<string, string[]>();
  const at = new Map<string, Node>();
  const own = new Map<string, Tri[]>();
  for (const t of tris)
    for (const n of t) {
      at.set(n.id, n);
      own.set(n.id, [...(own.get(n.id) ?? []), t]);
    }
  for (const [a, b] of border(tris)) {
    beside.set(a.id, [...(beside.get(a.id) ?? []), b.id]);
    beside.set(b.id, [...(beside.get(b.id) ?? []), a.id]);
  }
  const now = ([a, b, c]: Tri): Tri => [at.get(a.id) ?? a, at.get(b.id) ?? b, at.get(c.id) ?? c];
  const stands = (t: Tri): boolean => {
    const [a, b, c] = now(t);
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 1 && offWater(o, [a, b, c]);
  };
  for (let round = 0; round < ROUNDS; round++)
    for (const [id, others] of beside) {
      const n = at.get(id);
      const [p, q] = others.map((k) => at.get(k));
      // Where two woods meet in one corner it has four neighbours: it holds them together.
      if (!n || !p || !q || others.length !== 2) continue;
      if (n.x === x0 || n.x === x1 || n.y === y0 || n.y === y1) continue;
      const to = (v: number, a: number, b: number): number => v + ((a + b) / 2 - v) * ROUNDER;
      at.set(id, { ...n, x: to(n.x, p.x, q.x), y: to(n.y, p.y, q.y) });
      if (!(own.get(id) ?? []).every(stands)) at.set(id, n);
    }
  return tris.map(now);
}

/** Places looked at along each side of a triangle. */
const LOOK = 6;

/** Whether no water reaches into the triangle `a b c`. `banks` is a distance, so it clears a circle of that
 * size round where it is asked; what is left is asked again in quarters, down to half a metre. */
function dry(banks: (x: number, y: number) => number, a: Point, b: Point, c: Point): boolean {
  const mid: Point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
  const clear = banks(mid[0], mid[1]);
  if (clear <= 0) return false;
  const reach = Math.max(...[a, b, c].map((p) => dmath.hypot(p[0] - mid[0], p[1] - mid[1])));
  if (clear >= reach) return true;
  // (No answer at this size either: water a hand wide may lie between the places asked at.)
  if (reach < 0.5) return false;
  const half = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const [ab, bc, ca] = [half(a, b), half(b, c), half(c, a)];
  return (
    dry(banks, ab, bc, ca) &&
    dry(banks, a, ab, ca) &&
    dry(banks, ab, b, bc) &&
    dry(banks, ca, bc, c)
  );
}
type Point = readonly [number, number];

/** Whether a triangle lies clear of the water: a river is narrower than the lattice, and can run between
 * two nodes that are both wood, and on a large tile between two of the places looked at. */
export function offWater(o: CanopyOptions, [a, b, c]: Tri): boolean {
  if (!o.banks) return true;
  for (let i = 0; i <= LOOK; i++)
    for (let j = 0; i + j <= LOOK; j++) {
      const [u, v] = [i / LOOK, j / LOOK];
      const [x, y] = [
        a.x + (b.x - a.x) * u + (c.x - a.x) * v,
        a.y + (b.y - a.y) * u + (c.y - a.y) * v,
      ];
      if (o.banks(x, y) < 0.5 * keepsOff(o)) return false;
    }
  return dry(o.banks, [a.x, a.y], [b.x, b.y], [c.x, c.y]);
}
