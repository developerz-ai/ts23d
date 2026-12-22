// The river must show along its whole length at every LOD. A water surface laid over ground it was
// not cut into dips under every hump between two of its rows and reads as a chain of dark blobs;
// a far LOD's coarse ground can bury a river its near LOD shows.

import { type Check, dmath, type Mesh } from '@developerz.ai/ts23d';
import { OPEN_WATER } from './river-rows.ts';
import { acrossRiver } from './water.ts';

/** Highest upward-facing surface of `ground` over (x, y), −Infinity off its plan. */
export function groundHeight(ground: Mesh): (x: number, y: number) => number {
  const P = ground.positions;
  const I = ground.indices;
  const cell = 50;
  const bins = new Map<string, number[]>();
  const at = (k: number, c: number): number => P[(I[k] ?? 0) * 3 + c] ?? 0;
  /** Twice the signed plan area of (p, q, r): positive when the triangle faces up. */
  const area = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  for (let t = 0; t < I.length; t += 3) {
    const xs = [at(t, 0), at(t + 1, 0), at(t + 2, 0)] as const;
    const ys = [at(t, 1), at(t + 1, 1), at(t + 2, 1)] as const;
    if (area(xs[0], ys[0], xs[1], ys[1], xs[2], ys[2]) < 1e-3) continue;
    for (let i = Math.floor(Math.min(...xs) / cell); i <= Math.floor(Math.max(...xs) / cell); i++)
      for (
        let j = Math.floor(Math.min(...ys) / cell);
        j <= Math.floor(Math.max(...ys) / cell);
        j++
      ) {
        const key = `${i},${j}`;
        const bin = bins.get(key);
        if (bin) bin.push(t);
        else bins.set(key, [t]);
      }
  }
  return (x, y) => {
    let top = -Infinity;
    for (const t of bins.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`) ?? []) {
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

/** The water is looked at in pieces with sides no longer than this, m. */
const LOOK = 2;

/**
 * Share (0..1) of the open water of a `waterSurface` that lies under the ground. Its two edge strips
 * are tucked into the banks on purpose; the strip's V says which triangles those are.
 */
export function buried(ground: Mesh, water: Mesh): number {
  const height = groundHeight(ground);
  const P = water.positions;
  let all = 0;
  let under = 0;
  for (let t = 0; t < water.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => water.indices[t + k] ?? 0);
    if (ids.some((v) => Math.abs(acrossRiver(water.uvs[v * 2 + 1] ?? 0)) > OPEN_WATER + 0.01))
      continue;
    const at = (k: number, c: number): number => P[(ids[k] ?? 0) * 3 + c] ?? 0;
    const [ux, uy, vx, vy] = [
      at(1, 0) - at(0, 0),
      at(1, 1) - at(0, 1),
      at(2, 0) - at(0, 0),
      at(2, 1) - at(0, 1),
    ];
    const size = Math.abs(ux * vy - uy * vx) / 2;
    if (size === 0) continue;
    // A ridge can cross a triangle beside its middle: n² pieces of one size, each looked at in its own.
    const long = Math.max(dmath.hypot(ux, uy), dmath.hypot(vx, vy), dmath.hypot(vx - ux, vy - uy));
    const n = Math.max(1, Math.ceil(long / LOOK));
    let hidden = 0;
    const look = (i: number, j: number): void => {
      const [u, v] = [i / n, j / n];
      const read = (c: number): number =>
        at(0, c) + (at(1, c) - at(0, c)) * u + (at(2, c) - at(0, c)) * v;
      if (height(read(0), read(1)) > read(2)) hidden++;
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i + j < n; i++) {
        look(i + 1 / 3, j + 1 / 3);
        if (i + j + 1 < n) look(i + 2 / 3, j + 2 / 3);
      }
    all += size;
    under += (size * hidden) / (n * n);
  }
  return all > 0 ? under / all : 1;
}

/** Recipe check: at most 1 % of the open water of the `water` part lies under the `ground` part. */
export const riverShows =
  (water: string, ground: string): Check =>
  (asset) => {
    const mesh = (name: string): Mesh | undefined =>
      asset.parts.find((p) => p.name === name)?.mesh ?? undefined;
    const [w, g] = [mesh(water), mesh(ground)];
    if (!w || !g)
      return [
        {
          message: `no '${w ? ground : water}' part to check the river against`,
          fix: 'name the water and ground parts of this asset in riverShows(water, ground)',
        },
      ];
    const share = buried(g, w);
    return share <= 0.01
      ? []
      : [
          {
            message: `${(share * 100).toFixed(1)} % of '${water}' lies under '${ground}' at LOD${asset.lod}: the river reads as broken blobs`,
            fix: 'cut its bed into the height grid first (cutBed), widen the bed, or raise the far surface (`lift`)',
            part: water,
          },
        ];
  };
