// The far rock's gold: one line that runs on over plane after plane and branches where three blocks meet.
// The cracks are marched over the far mesh itself: a corner belongs to a block, a seam crosses every edge
// between two blocks whose crack is filled, and goes from edge to edge over the plane between them. Both planes
// at an edge take the same two points of it, so nothing parts. (Cut out of the planes as near by, far gold was
// a few almonds: one broad place on a long seam, and the whole of it was left out.)

import {
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { trueBand } from '../_lib/terrain/strip-inset.ts';
import { grown, type Link } from './far-choice.ts';
import type { FractureNetwork } from './fractures.ts';
import { ORE } from './regolith.ts';
import { along, cross, dot, len, norm, type V } from './vec.ts';

/** Where a seam crosses an edge of the rock. */
interface Node {
  readonly at: V;
  /** Along the edge, the way out there, and how far the nearer end of the edge is, m. */
  readonly u: V;
  readonly n: V;
  readonly room: number;
}
/** The sides the gold is spread over, and the share each has of it; the side it is shown from is added. */
const SIDES: readonly Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
];
/** Gold reckoned at one width, m², with which a side is as rich as near by: ends and short edges take a third off. */
const ENOUGH = 1.9;

const minus = (a: Vec3, b: Vec3): V => along(a, b, -1);

const ORIGIN: V = [0, 0, 0];

/** What the net asks of the cracks it follows. */
export type Blocks = Pick<FractureNetwork, 'seek' | 'block' | 'filled' | 'side'>;

/** Every way a filled crack takes over `rock`, plane by plane. */
function march(rock: Mesh, cracks: Blocks, sides: readonly Vec3[], half: number) {
  const ids = new Map<string, number>();
  const points: V[] = [];
  const out: V[] = [];
  const block: number[] = [];
  const read = (a: Float32Array, v: number): V => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const corner = Array.from({ length: rock.positions.length / 3 }, (_, v) => {
    const p = read(rock.positions, v);
    const key = p.map((x) => Math.round(x * 1e4)).join();
    let id = ids.get(key);
    if (id === undefined) {
      id = points.push(p) - 1;
      ids.set(key, id);
      cracks.seek(p);
      block.push(cracks.block);
      out.push([0, 0, 0]);
    }
    out[id] = along(out[id] ?? [0, 0, 0], read(rock.normals, v), 1);
    return id;
  });
  const nodes: Node[] = [];
  const crossing = new Map<string, number>();
  const nodeOn = (i: number, j: number): number | undefined => {
    const [a, b] = [Math.min(i, j), Math.max(i, j)];
    const [from, to] = [block[a] ?? 0, block[b] ?? 0];
    if (from === to || !cracks.filled(from, to)) return undefined;
    const key = `${a}_${b}`;
    const known = crossing.get(key);
    if (known !== undefined) return known;
    const [p, q] = [points[a] ?? ORIGIN, points[b] ?? ORIGIN];
    const [d0, d1] = [cracks.side(p, from, to), cracks.side(q, from, to)];
    const t = d0 === d1 ? 0.5 : Math.min(0.8, Math.max(0.2, d0 / (d0 - d1)));
    const way = minus(q, p);
    const long = len(...way);
    const id = nodes.push({
      at: along(p, way, t),
      u: norm(way),
      n: norm(along(norm(out[a] ?? [0, 0, 1]), norm(out[b] ?? [0, 0, 1]), 1)),
      room: long * Math.min(t, 1 - t),
    });
    crossing.set(key, id - 1);
    return id - 1;
  };
  const links: Link[] = [];
  for (let t = 0; t < rock.indices.length; t += 3) {
    const [i, j, k] = [0, 1, 2].map((c) => corner[rock.indices[t + c] ?? 0] ?? 0) as [
      number,
      number,
      number,
    ];
    const on = [nodeOn(i, j), nodeOn(j, k), nodeOn(k, i)].filter((n) => n !== undefined);
    if (on.length === 0) continue;
    const [a, b, c] = [i, j, k].map((v) => points[v] ?? [0, 0, 0]) as [V, V, V];
    const face = norm(cross(minus(b, a), minus(c, a)));
    const ends = on.map((n) => nodes[n]?.at ?? a);
    // A crack that leaves by no other edge pinches out in the middle of the plane.
    const middle = on.length === 1 ? mean([a, b, c]) : mean(ends);
    const long =
      on.length === 2
        ? len(...minus(ends[0] ?? a, ends[1] ?? a))
        : ends.reduce((s, e) => s + len(...minus(e, middle)), 0);
    const shown = sides.map((s) => {
      const seen = dot(face, s);
      // Nearly edge-on it is foreshortened to a line.
      return seen > 0.4 ? (on.length === 1 ? 1 : 2) * half * long * seen : 0;
    });
    links.push({ nodes: on, face, middle, shown });
  }
  return { nodes, links };
}

const mean = (ps: readonly V[]): V => {
  const sum = ps.reduce<V>((s, p) => along(s, p, 1), [0, 0, 0]);
  return along([0, 0, 0], sum, 1 / Math.max(1, ps.length));
};

/** The far seams of `rock` in at most `most` triangles, about `half` m wide each way, `lift` m over it. */
export function farSeams(
  rock: Mesh,
  cracks: Blocks,
  rng: Rng,
  o: {
    readonly half: number;
    readonly lift: number;
    readonly most: number;
    /** Which way the rock shows its face. */
    readonly lens: Vec3;
    readonly tint: (p: Vec3) => Vec3;
  },
): Mesh {
  const sides = [...SIDES, o.lens];
  const { nodes, links } = march(rock, cracks, sides, o.half);
  const taken = [...grown(links, o.most, sides.length)].map((i) => links[i] as Link);
  const met = new Map<number, V[]>();
  for (const { nodes: on, middle } of taken) {
    for (const n of on) {
      const way = norm(minus(nodes[n]?.at ?? middle, middle));
      met.set(n, [...(met.get(n) ?? []), way]);
    }
  }
  const swell = valueNoise(rng.fork('swell'), { scale: 1.1, octaves: 2 });
  // Where a side has few cracks to fill, those it has are filled wider.
  const wider = sides.map((_, s) => {
    const have = taken.reduce((sum, l) => sum + (l.shown[s] ?? 0), 0);
    return Math.min(1.75, Math.max(1, ENOUGH / Math.max(have, 1e-6)));
  });
  const width = (n: V): number => {
    const w = SIDES.map((s) => Math.max(0, dot(n, s)) * Math.max(0, dot(n, s)));
    const all = w.reduce((a, b) => a + b, 1e-9);
    return (o.half * w.reduce((a, b, s) => a + b * (wider[s] ?? 1), 1e-9)) / all;
  };
  const b = new MeshBuilder();
  const corner = (p: V, n: V): number =>
    b.vertex({ p: along(p, n, o.lift), n, uv: [0, 0], color: o.tint(p) });
  /** The two points of an edge between which a seam crosses it, `d` its way there: right, then left. */
  const across = (id: number, d: V, face: V): V[] => {
    const node = nodes[id] as Node;
    const ways = met.get(id) ?? [];
    // Where the seam ends it comes to a point.
    if (ways.length < 2) return [node.at];
    const [w0 = d, w1 = d] = ways;
    const line = norm(minus(w0, w1));
    const slant = Math.max(0.4, Math.sqrt(Math.max(0, 1 - dot(line, node.u) * dot(line, node.u))));
    const half = width(node.n) * Math.min(1.3, Math.max(0.65, 1 + 0.8 * swell(node.at)));
    const w = Math.min(half / slant, 0.9 * node.room);
    const left = dot(cross(face, d), node.u) > 0 ? 1 : -1;
    return [along(node.at, node.u, -left * w), along(node.at, node.u, left * w)];
  };
  const fan = (points: readonly V[], n: (p: V) => V): void => {
    const ids = points.map((p) => corner(p, n(p)));
    for (let k = 1; k + 1 < ids.length; k++) b.tri(ids[0] ?? 0, ids[k] ?? 0, ids[k + 1] ?? 0);
  };
  for (const { nodes: on, face, middle } of taken) {
    const ends = on.map((n) => nodes[n] as Node);
    const near = (p: V): V =>
      ends.reduce((a, e) => (len(...minus(e.at, p)) < len(...minus(a.at, p)) ? e : a)).n;
    const [first, second] = ends;
    if (!first) continue;
    if (!second) {
      const [r0 = first.at, l0] = across(on[0] ?? 0, norm(minus(middle, first.at)), face);
      if (l0) fan([r0, middle, l0], near);
      continue;
    }
    if (ends.length === 2) {
      const d = norm(minus(second.at, first.at));
      const [r0 = first.at, l0] = across(on[0] ?? 0, d, face);
      const [r1 = second.at, l1] = across(on[1] ?? 0, d, face);
      fan([r0, r1, ...(l1 ? [l1] : []), ...(l0 ? [l0] : [])], near);
      continue;
    }
    // Three spokes round a middle, in order round the plane.
    const east = norm(minus(first.at, middle));
    const north = cross(face, east);
    const spokes = on
      .map((id) => ({ id, d: norm(minus((nodes[id] as Node).at, middle)) }))
      .sort((s, t) => turn(s.d, east, north) - turn(t.d, east, north));
    const corners = spokes.map(({ d }, k) => {
      const next = spokes[(k + 1) % 3]?.d ?? d;
      const from = turn(d, east, north);
      const gap = (turn(next, east, north) - from + 2 * Math.PI) % (2 * Math.PI);
      const a = from + gap / 2;
      const far = Math.min(2 * o.half, o.half / Math.max(0.2, dmath.sin(gap / 2)));
      return along(along(middle, east, far * dmath.cos(a)), north, far * dmath.sin(a));
    });
    const flat = (): V => norm(mean(ends.map((e) => e.n)));
    fan(corners, flat);
    spokes.forEach(({ id, d }, k) => {
      const [r = middle, l] = across(id, d, face);
      fan([corners[(k + 2) % 3] ?? middle, r, ...(l ? [l] : []), corners[k] ?? middle], near);
    });
  }
  return ribbonUV(b.build(), ORE, trueBand(0.3), rng.fork('grain'));
}

/** The angle of `d` in a plane, 0 to a full turn from `east`. */
const turn = (d: V, east: V, north: V): number => {
  const a = dmath.atan2(dot(d, north), dot(d, east));
  return a < 0 ? a + 2 * Math.PI : a;
};
