// Forest on a far terrain tile. The near forest is thousands of thin spires; a far tile can pay for a few
// hundred triangles. Spent on separate trees they were dots on bare ground, spent on broad stands they
// were loose dark triangles as large as a ridge. From afar a forest is its canopy: one continuous, bumpy
// surface a tree's height over the ground, its edge drawn where the woods end. There it slopes down into
// the ground all round, as the crowns of a wood's edge do, and is open at its foot. (Upright, the edge made
// every wood a slab that lay on the land.)

import { dmath, type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import {
  border,
  type CanopyOptions,
  copsesDropped,
  LOW,
  lattice,
  type Node,
  offWater,
  rounded,
  type Tri,
  WOOD,
  woods,
} from './canopy-lattice.ts';
import { MAP, TERRAIN_CANOPY } from './materials.ts';
import { ribbonUV } from './ribbon-uv.ts';
import { trueBand } from './strip-inset.ts';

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

/** The ground under a wood's edge is looked at this often, m: a far tile's facets are tens of metres wide, and
 * what a notch between two looks could still be deeper by is under the foot's own depth. */
const NOTCH = 4;

/** How far the edge of a wood slopes out from its last crowns, in their heights. */
const SLOPE = 1.6;

/** Where each corner of the edge comes down: out from the wood by the slope, but not off the tile, nor
 * nearer to water than half as far as the corner itself. */
function feetOf(o: CanopyOptions, rim: readonly (readonly [Node, Node])[]): Map<string, Vec3> {
  const [x0, y0, x1, y1] = o.grid.rect;
  const way = new Map<string, readonly [Node, number, number]>();
  for (const [a, b] of rim)
    for (const n of [a, b]) {
      const [, x, y] = way.get(n.id) ?? [n, 0, 0];
      const long = dmath.hypot(b.x - a.x, b.y - a.y) || 1;
      way.set(n.id, [n, x + (b.y - a.y) / long, y + (a.x - b.x) / long]);
    }
  const inside = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
  const feet = new Map<string, Vec3>();
  for (const [id, [n, x, y]] of way) {
    const long = dmath.hypot(x, y) || 1;
    const dry = o.banks ? Math.max(0, o.banks(n.x, n.y) / 2) : Infinity;
    // (A corner on the tile's own edge comes down along it.)
    const run = Math.min(SLOPE * LOW * o.tall[0], dry) / long;
    const at = (v: number, d: number, lo: number, hi: number): number =>
      v === lo || v === hi ? v : inside(v + d * run, lo, hi);
    const [fx, fy] = [at(n.x, x, x0, x1), at(n.y, y, y0, y1)];
    feet.set(id, [fx, fy, o.ground(fx, fy)]);
  }
  // No notch in the ground between two feet may come out under the edge: both stand that much deeper.
  const deep = new Map<string, number>();
  for (const [a, b] of rim) {
    const [p, q] = [feet.get(a.id), feet.get(b.id)];
    if (!p || !q) continue;
    const looks = Math.ceil(dmath.hypot(q[0] - p[0], q[1] - p[1]) / NOTCH);
    let notch = 0;
    for (let i = 1; i < looks; i++) {
      const t = i / looks;
      const [x, y, z] = [0, 1, 2].map((c) => (p[c] ?? 0) + ((q[c] ?? 0) - (p[c] ?? 0)) * t);
      notch = Math.max(notch, (z ?? 0) - o.ground(x ?? 0, y ?? 0));
    }
    for (const n of [a, b]) deep.set(n.id, Math.max(deep.get(n.id) ?? 0, notch));
  }
  // Well into the ground.
  for (const [id, p] of feet)
    feet.set(id, [p[0], p[1], p[2] - (deep.get(id) ?? 0) - 0.3 * o.tall[0]]);
  return feet;
}

/** The finest pitch tried, m, and the step from each to the next. */
const FINEST = 24;
const COARSER = 1.04;
/** Places along each side of the tile where the wood is measured. */
const SURVEY = 96;

/** How many steps up from `FINEST` a lattice still has more triangles than it may, by the wood's area alone:
 * the search starts there. (From the finest up, a tile of 4 km built thirty lattices of up to 30,000 nodes
 * to throw them away.) */
function startOf({ grid, forest, triangles }: CanopyOptions): number {
  const [x0, y0, x1, y1] = grid.rect;
  let wooded = 0;
  for (let j = 0; j < SURVEY; j++)
    for (let i = 0; i < SURVEY; i++) {
      const [u, v] = [(i + 0.5) / SURVEY, (j + 0.5) / SURVEY];
      if (forest(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v) > WOOD) wooded++;
    }
  const size = ((x1 - x0) * (y1 - y0) * wooded) / (SURVEY * SURVEY);
  // Of the wood by this count, half may be lost to its edges, its copses and the river's banks.
  const pitch = Math.sqrt((0.5 * size) / (0.433 * triangles));
  return Math.max(0, Math.floor(dmath.log(pitch / FINEST) / dmath.log(COARSER)));
}

interface Wood {
  readonly tris: readonly Tri[];
  /** Its border, edge by edge. */
  readonly rim: readonly (readonly [Node, Node])[];
}

/** The far forest: canopy and skirt, at the finest lattice its triangles allow. */
export function canopy(o: CanopyOptions): Mesh {
  const seed = o.rng.int(0, 0x7fffffff);
  const cutTo = (steps: number): Wood => {
    let pitch = FINEST;
    for (let k = 0; k < steps; k++) pitch *= COARSER;
    const tris = copsesDropped(
      woods(lattice(o, pitch, seed), LOW * o.tall[0]).filter((t) => offWater(o, t)),
    );
    return { tris, rim: border(tris) };
  };
  const fits = ({ tris, rim }: Wood): boolean => tris.length + 2 * rim.length <= o.triangles;
  let wood: Wood = { tris: [], rim: [] };
  // (For no triangles at all there is no lattice to look for.)
  if (o.triangles > 0) {
    let steps = startOf(o);
    do wood = cutTo(++steps);
    while (!fits(wood));
    // Where a river takes most of the wood, the estimate starts so coarse that no node may stand on what
    // is left.
    while (wood.tris.length === 0 && steps > 1) {
      const finer = cutTo(--steps);
      if (!fits(finer)) break;
      wood = finer;
    }
  }
  const tris = rounded(o, wood.tris);
  const rim = border(tris);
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
  const feet = feetOf(o, rim);
  for (const [a, b] of rim) {
    const [p, q] = [feet.get(a.id), feet.get(b.id)];
    if (!p || !q) continue;
    // Lit from above as the crowns are, and darker towards the ground.
    const out = unit(cross(sub(q, p), sub(top(a), p)));
    const lit = unit([out[0], out[1], Math.max(0.6, out[2])]);
    mb.quad(put(p, lit, 0.5), put(q, lit, 0.5), put(top(b), lit, 0.74), put(top(a), lit, 0.74));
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
