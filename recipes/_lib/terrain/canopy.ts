// Forest on a far terrain tile. The near forest is thousands of thin spires; a far tile can pay for a few
// hundred triangles. Spent on separate trees they were dots on bare ground, spent on broad stands they
// were loose dark triangles as large as a ridge. From afar a forest is its canopy: one closed, bumpy
// surface a tree's height over the ground, its edge drawn where the woods end, with a dark skirt under it.

import {
  createRng,
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  type TerrainGrid,
  type Vec3,
} from '@developerz.ai/ts23d';
import { MAP, TERRAIN_CANOPY } from './materials.ts';
import { ribbonUV } from './ribbon-uv.ts';
import { trueBand } from './strip-inset.ts';

export interface CanopyOptions {
  readonly grid: TerrainGrid;
  /** The ground as this LOD draws it, and how much of it is wood (0..1), at (x, y). */
  readonly ground: (x: number, y: number) => number;
  readonly forest: (x: number, y: number) => number;
  /** Most triangles it may take. */
  readonly triangles: number;
  /** Lowest and highest crowns over the ground, m. */
  readonly tall: readonly [number, number];
  readonly color: Vec3;
  readonly rng: Rng;
}

/** Wood where more than this share of the ground round a point is wooded. */
const WOOD = 0.42;
/** Fewer triangles than this on their own are a copse nobody would miss, and read as litter. */
const COPSE = 5;

interface Node {
  readonly x: number;
  readonly y: number;
  /** Over `WOOD` inside the forest, under it outside. */
  readonly wood: number;
  readonly id: string;
  /** Crown height over the ground, m, and tone. */
  tall: number;
  readonly tone: number;
}
type Tri = readonly [Node, Node, Node];

/** A triangular lattice of jittered nodes over the tile, `pitch` metres apart, reaching its edges. */
function lattice(o: CanopyOptions, pitch: number, seed: number): Node[][] {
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
        wood: share(px, py) - WOOD,
        id: `${i},${j}`,
        tall: r.range(o.tall[0], o.tall[1]),
        tone: r.range(0.86, 1.14),
      };
    }),
  );
}

/** The lattice's triangles cut to the wood: its edge runs where the share crosses `WOOD`. */
function woods(nodes: readonly (readonly Node[])[], low: number): Tri[] {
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
  return copsesDropped(out);
}

/** The triangles in pieces of at least `COPSE`, joined over shared corners. */
function copsesDropped(tris: readonly Tri[]): Tri[] {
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
function border(tris: readonly Tri[]): (readonly [Node, Node])[] {
  const seen = new Map<string, readonly [Node, Node] | undefined>();
  for (const t of tris)
    t.forEach((a, k) => {
      const b = t[(k + 1) % 3] ?? a;
      const key = [a.id, b.id].sort().join('/');
      seen.set(key, seen.has(key) ? undefined : [a, b]);
    });
  return [...seen.values()].flatMap((e) => (e ? [e] : []));
}

/** Lifts the crowns wherever the ground between them would come through. */
function clearOf(ground: CanopyOptions['ground'], tris: readonly Tri[], least: number): void {
  for (let pass = 0; pass < 3; pass++)
    for (const t of tris)
      for (const [u, v, w] of [
        [1, 1, 1],
        [2, 2, 0],
        [0, 2, 2],
        [2, 0, 2],
      ] as const) {
        const s = u + v + w;
        const on = (f: (n: Node) => number): number =>
          (u * f(t[0]) + v * f(t[1]) + w * f(t[2])) / s;
        const over =
          on((n) => ground(n.x, n.y) + n.tall) -
          ground(
            on((n) => n.x),
            on((n) => n.y),
          );
        if (over < least) for (const n of t) n.tall += least - over;
      }
}

/** The far forest: canopy and skirt, at the finest lattice its triangles allow. */
export function canopy(o: CanopyOptions): Mesh {
  const seed = o.rng.int(0, 0x7fffffff);
  let pitch = 24;
  let tris: Tri[] = [];
  let rim: (readonly [Node, Node])[] = [];
  do {
    pitch *= 1.04;
    tris = woods(lattice(o, pitch, seed), 0.6 * o.tall[0]);
    rim = border(tris);
  } while (tris.length + 2 * rim.length > o.triangles);
  clearOf(o.ground, tris, 0.25 * o.tall[0]);
  const top = (n: Node): Vec3 => [n.x, n.y, o.ground(n.x, n.y) + n.tall];
  const normals = new Map<string, Vec3>();
  for (const t of tris) {
    const [a, b, c] = [top(t[0]), top(t[1]), top(t[2])];
    const n = cross(sub(b, a), sub(c, a));
    for (const { id } of t) {
      const m = normals.get(id) ?? [0, 0, 0];
      normals.set(id, [m[0] + n[0], m[1] + n[1], m[2] + n[2]]);
    }
  }
  const mb = new MeshBuilder();
  // The painted gaps between the crowns take a quarter of the light: the paint is that much lighter.
  const put = (p: Vec3, n: Vec3, tone: number): number => {
    const k = 1.35 * tone;
    return mb.vertex({ p, n, uv: [0, 0], color: [o.color[0] * k, o.color[1] * k, o.color[2] * k] });
  };
  const ids = new Map<string, number>();
  const crown = (n: Node): number => {
    const id = ids.get(n.id) ?? put(top(n), unit(normals.get(n.id) ?? [0, 0, 1]), n.tone);
    ids.set(n.id, id);
    return id;
  };
  for (const [a, b, c] of tris) mb.tri(crown(a), crown(b), crown(c));
  for (const [a, b] of rim) {
    const out = unit([b.y - a.y, a.x - b.x, 0]);
    // Well into the ground: between two feet it may dip.
    const foot = (n: Node): Vec3 => [n.x, n.y, o.ground(n.x, n.y) - 0.3 * o.tall[0]];
    mb.quad(
      put(foot(a), out, 0.4),
      put(foot(b), out, 0.4),
      put(top(b), out, 0.62),
      put(top(a), out, 0.62),
    );
  }
  return ribbonUV(mb.build(), TERRAIN_CANOPY, trueBand(128), o.rng.fork('crowns'), MAP);
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unit(v: Vec3): Vec3 {
  const l = dmath.norm(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
