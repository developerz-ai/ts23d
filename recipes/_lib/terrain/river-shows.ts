// The river must show along its whole length at every LOD. A water surface laid over ground it was
// not cut into dips under every hump between two of its rows and reads as a chain of dark blobs;
// a far LOD's coarse ground can bury a river its near LOD shows, and a far wood drawn as one canopy can
// close over it.

import { type Check, dmath, type Mesh, merge, worldMeshes } from '@developerz.ai/ts23d';
import { OPEN_WATER } from './river-rows.ts';
import { acrossRiver } from './water.ts';

/** Side of the boxes that ground triangles are sorted into, m. */
const CELL = 50;

/** Twice the signed plan area of (p, q, r): positive when the triangle faces up. */
const area = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number =>
  (qx - px) * (ry - py) - (qy - py) * (rx - px);

/** The upward-facing triangles of a mesh by the boxes they lie in, each as its first index. */
function sorted(ground: Mesh): Map<string, number[]> {
  const P = ground.positions;
  const I = ground.indices;
  const bins = new Map<string, number[]>();
  const at = (k: number, c: number): number => P[(I[k] ?? 0) * 3 + c] ?? 0;
  for (let t = 0; t < I.length; t += 3) {
    const xs = [at(t, 0), at(t + 1, 0), at(t + 2, 0)] as const;
    const ys = [at(t, 1), at(t + 1, 1), at(t + 2, 1)] as const;
    if (area(xs[0], ys[0], xs[1], ys[1], xs[2], ys[2]) < 1e-3) continue;
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++)
      for (
        let j = Math.floor(Math.min(...ys) / CELL);
        j <= Math.floor(Math.max(...ys) / CELL);
        j++
      ) {
        const key = `${i},${j}`;
        const bin = bins.get(key);
        if (bin) bin.push(t);
        else bins.set(key, [t]);
      }
  }
  return bins;
}

/** Highest upward-facing surface of `ground` over (x, y), −Infinity off its plan. */
export function groundHeight(ground: Mesh): (x: number, y: number) => number {
  const P = ground.positions;
  const I = ground.indices;
  const bins = sorted(ground);
  const at = (k: number, c: number): number => P[(I[k] ?? 0) * 3 + c] ?? 0;
  return (x, y) => {
    let top = -Infinity;
    for (const t of bins.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []) {
      const [ax, ay, bx, by] = [at(t, 0), at(t, 1), at(t + 1, 0), at(t + 1, 1)];
      const [cx, cy] = [at(t + 2, 0), at(t + 2, 1)];
      const whole = area(ax, ay, bx, by, cx, cy);
      const u = area(bx, by, cx, cy, x, y) / whole;
      const v = area(cx, cy, ax, ay, x, y) / whole;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      top = Math.max(top, u * at(t, 2) + v * at(t + 1, 2) + (1 - u - v) * at(t + 2, 2));
    }
    return top;
  };
}

/** A corner of a piece of water: its place, and how far something stands over it there. */
type Spot = readonly [x: number, y: number, over: number];

/** The part of a convex piece where `f`, which runs straight across it, is over 0. */
function part(piece: readonly Spot[], f: (s: Spot) => number): Spot[] {
  return piece.flatMap((a, i): Spot[] => {
    const b = piece[(i + 1) % piece.length] ?? a;
    const [from, to] = [f(a), f(b)];
    const kept = from >= 0 ? [a] : [];
    if (from * to >= 0) return kept;
    const t = from / (from - to);
    return [
      ...kept,
      [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    ];
  });
}

const plan = (piece: readonly Spot[]): number =>
  piece.reduce((sum, a, i) => {
    const b = piece[(i + 1) % piece.length] ?? a;
    return sum + (a[0] * b[1] - a[1] * b[0]) / 2;
  }, 0);

/** Plan area of a convex `piece` that lies under any of `covers`, convex pieces of it: each place once. */
function union(piece: readonly Spot[], covers: readonly (readonly Spot[])[]): number {
  if (covers.length < 2) return covers.reduce((sum, c) => sum + plan(c), 0);
  let open: (readonly Spot[])[] = [piece];
  for (const cover of covers)
    open = open.flatMap((rest) => {
      const out: Spot[][] = [];
      let inside = rest;
      // What lies outside one side of the cover stays open; the rest goes on to its next side.
      cover.forEach((a, i) => {
        const b = cover[(i + 1) % cover.length] ?? a;
        const left = (s: Spot): number => area(a[0], a[1], b[0], b[1], s[0], s[1]);
        out.push(part(inside, (s) => -left(s)));
        inside = part(inside, left);
      });
      return out.filter((p) => plan(p) > 1e-9);
    });
  return plan(piece) - open.reduce((sum, p) => sum + plan(p), 0);
}

/** The triangles of open water of a `waterSurface`, turned face up. Its two edge strips are tucked into the
 * banks on purpose; the strip's V says which triangles those are. */
function openWater(water: Mesh): (readonly [Spot, Spot, Spot])[] {
  const P = water.positions;
  return Array.from({ length: water.indices.length / 3 }, (_, t) =>
    [0, 1, 2].map((k) => water.indices[t * 3 + k] ?? 0),
  ).flatMap((ids) => {
    if (ids.some((v) => Math.abs(acrossRiver(water.uvs[v * 2 + 1] ?? 0)) > OPEN_WATER + 0.01))
      return [];
    const at = (k: number): Spot => {
      const v = (ids[k] ?? 0) * 3;
      return [P[v] ?? 0, P[v + 1] ?? 0, P[v + 2] ?? 0];
    };
    const [a, b, c] = [at(0), at(1), at(2)];
    const size = area(a[0], a[1], b[0], b[1], c[0], c[1]);
    if (size === 0) return [];
    return [size > 0 ? ([a, b, c] as const) : ([a, c, b] as const)];
  });
}

/**
 * Share (0..1) of the open `water` that lies under `ground`: the plan area of each piece of water that a
 * piece of ground stands over, cut out and added up. (Looked at every 2 m, a ridge half a metre wide fell
 * between two looks.) Water under several layers counts once.
 */
export function buried(ground: Mesh, water: Mesh): number {
  const bins = sorted(ground);
  const corner = (i: number): Spot => {
    const v = (ground.indices[i] ?? 0) * 3;
    return [ground.positions[v] ?? 0, ground.positions[v + 1] ?? 0, ground.positions[v + 2] ?? 0];
  };
  let [all, under] = [0, 0];
  for (const piece of openWater(water)) {
    const size = plan(piece);
    const [xs, ys, zs] = [piece.map((p) => p[0]), piece.map((p) => p[1]), piece.map((p) => p[2])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const low = Math.min(...zs);
    const near = new Set<number>();
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++)
        for (const t of bins.get(`${i},${j}`) ?? []) near.add(t);
    const covers: Spot[][] = [];
    for (const t of near) {
      const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
      if (Math.max(a[2], b[2], c[2]) <= low) continue;
      if (Math.max(a[0], b[0], c[0]) <= x0 || Math.min(a[0], b[0], c[0]) >= x1) continue;
      if (Math.max(a[1], b[1], c[1]) <= y0 || Math.min(a[1], b[1], c[1]) >= y1) continue;
      const whole = area(a[0], a[1], b[0], b[1], c[0], c[1]);
      const side = (p: Spot, q: Spot) => (s: Spot) => area(p[0], p[1], q[0], q[1], s[0], s[1]);
      const shared = part(part(part(piece, side(a, b)), side(b, c)), side(c, a));
      if (shared.length < 3) continue;
      // From here on: how far the ground stands over the water.
      const over = shared.map((s): Spot => {
        const [u, v] = [side(b, c)(s) / whole, side(c, a)(s) / whole];
        return [s[0], s[1], u * a[2] + v * b[2] + (1 - u - v) * c[2] - s[2]];
      });
      const cover = part(over, (s) => s[2] - 1e-6);
      if (plan(cover) > 1e-9) covers.push(cover);
    }
    all += size;
    under += union(piece, covers);
  }
  return all > 0 ? under / all : 1;
}

/** From the side the water is looked at in pieces with sides no longer than this, m. */
const LOOK = 2;

/** Share (0..1) of the open `water` that has something of `m` over it, looked at piece by piece: seen
 * aslant, trees stand behind each other, and each place counts once. */
function screened(m: Mesh, water: Mesh): number {
  const height = groundHeight(m);
  let [all, under] = [0, 0];
  for (const [a, b, c] of openWater(water)) {
    const size = plan([a, b, c]);
    const long = Math.max(
      dmath.hypot(b[0] - a[0], b[1] - a[1]),
      dmath.hypot(c[0] - a[0], c[1] - a[1]),
      dmath.hypot(c[0] - b[0], c[1] - b[1]),
    );
    const n = Math.max(1, Math.ceil(long / LOOK));
    let hits = 0;
    const look = (i: number, j: number): void => {
      const read = (k: 0 | 1 | 2): number => a[k] + ((b[k] - a[k]) * i + (c[k] - a[k]) * j) / n;
      if (height(read(0), read(1)) > read(2)) hits++;
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i + j < n; i++) {
        look(i + 1 / 3, j + 1 / 3);
        if (i + j + 1 < n) look(i + 2 / 3, j + 2 / 3);
      }
    all += size;
    under += (size * hits) / (n * n);
  }
  return all > 0 ? under / all : 1;
}

/** How the river is looked at past what stands beside it, degrees: from its four quarters, half way up. */
const QUARTERS = [45, 135, 225, 315] as const;
const RISE = 45;
/** Most of the open water that may be hidden so, on the mean of the four views. */
const HIDDEN = 0.1;

/** `m` slid along the ground by its height, so that what lies on one line of sight to an eye at azimuth
 * `az` stands on one spot: whatever hides a thing from there lies over it. */
function towards(m: Mesh, az: number): Mesh {
  const out = 1 / dmath.tan((RISE * Math.PI) / 180);
  const [dx, dy] = [out * dmath.cos((az * Math.PI) / 180), out * dmath.sin((az * Math.PI) / 180)];
  return {
    ...m,
    positions: m.positions.map((v, i) =>
      i % 3 === 2 ? v : v - (m.positions[i - (i % 3) + 2] ?? 0) * (i % 3 ? dy : dx),
    ),
  };
}

/** Share (0..1) of the open `water` that `m`, which stands beside it, hides from four sides. */
export const hidden = (m: Mesh, water: Mesh): number =>
  QUARTERS.reduce((sum, az) => sum + screened(towards(m, az), towards(water, az)), 0) /
  QUARTERS.length;

/** Recipe check: at most 1 % of the open water of the `water` part lies under the `ground` part, and what
 * else the asset has, its woods above all, neither lies over it nor stands before it: all of it together,
 * for a river is as gone under ten stands as under one. */
export const riverShows =
  (water: string, ground: string): Check =>
  (asset) => {
    // (Where they stand in the asset: a part may be built elsewhere and moved there.)
    const placed = worldMeshes(asset.parts);
    const [w, g] = [placed.get(water), placed.get(ground)];
    if (!w || !g)
      return [
        {
          message: `no '${w ? ground : water}' part to check the river against`,
          fix: 'name the water and ground parts of this asset in riverShows(water, ground)',
        },
      ];
    const percent = (share: number): string => (share * 100).toFixed(1);
    const share = buried(g, w);
    const under =
      share <= 0.01
        ? []
        : [
            {
              message: `${percent(share)} % of '${water}' lies under '${ground}' at LOD${asset.lod}: the river reads as broken blobs`,
              fix: 'cut its bed into the height grid first (cutBed), widen the bed, or raise the far surface (`lift`)',
              part: water,
            },
          ];
    const others = [...placed].filter(([name]) => name !== water && name !== ground);
    const all = together(others.map(([, m]) => m));
    // The ground's own share counts with theirs, unless it is a finding by itself.
    const [over, before] = [buried(under.length > 0 ? all : together([g, all]), w), hidden(all, w)];
    if (over <= 0.01 && before <= HIDDEN) return under;
    const behind = others.flatMap(([name, m]) => {
      const [own, hides] = [buried(m, w), hidden(m, w)];
      if (own === 0 && hides === 0) return [];
      return [
        {
          message: `'${name}' lies over ${percent(own)} % of '${water}' at LOD${asset.lod} and hides ${percent(hides)} % of it from four sides: ${percent(over)} % and ${percent(before)} % together with the other parts`,
          fix: `keep '${name}' off the water and off the line of sight to it: canopy({ …, banks }) for a far wood`,
          part: name,
        },
      ];
    });
    return [...under, ...behind];
  };

/** One mesh of what may stand over the water, in place and shape alone: some of it may be skinned. */
const together = (meshes: readonly Mesh[]): Mesh =>
  merge(meshes.map(({ joints: _j, weights: _w, morphs: _m, ...shape }) => shape));
