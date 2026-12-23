// What the tests of a far face (LOD2) measure on the built animal: whether an eye has an iris, and whether the line
// of the mouth is there to be seen from the side. Counted in dark vertices a mouth passes that lies under the
// skin: it is looked for with rays.

import {
  type Asset,
  type Lod,
  type Mesh,
  triBvh,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rayHit } from '../finish/field.ts';

const part = (asset: Asset, lod: Lod, name: string): Mesh | undefined =>
  new Map(worldMeshes(compiled(asset, lod).parts)).get(name);

const colourAt = (m: Mesh, i: number): Vec3 => [
  m.colors[i * 3] ?? 1,
  m.colors[i * 3 + 1] ?? 1,
  m.colors[i * 3 + 2] ?? 1,
];

/** Vertices of the far head (LOD2) of the iris's own hue, however the wear and the grime have shaded it. */
export function farIris(asset: Asset, iris: Vec3): number {
  const head = part(asset, 2, 'head');
  let n = 0;
  for (let i = 0; head && i < head.colors.length / 3; i++) {
    const [r, g, b] = colourAt(head, i);
    const off = Math.max(Math.abs(g / r - iris[1] / iris[0]), Math.abs(b / r - iris[2] / iris[0]));
    if (r > 0.4 * iris[0] && off < 0.03) n++;
  }
  return n;
}

/** Of `SLICES` places along the far head's side, from behind the nose to before the corner of the mouth, the share where one
 *  looking at it from the side sees something black below `under` of its height. */
export function farMouth(asset: Asset, under = 0.6): number {
  const head = part(asset, 2, 'head');
  if (!head) return 0;
  const skin = triBvh(head);
  const span = (a: 0 | 2): [number, number] => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = a; i < head.positions.length; i += 3) {
      const v = head.positions[i] ?? 0;
      [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
    }
    return [lo, hi];
  };
  const [x, z] = [span(0), span(2)];
  let seen = 0;
  for (let s = 0; s < SLICES; s++) {
    const at = x[1] - (x[1] - x[0]) * (0.11 + (0.15 * s) / (SLICES - 1));
    const black = (k: number): boolean => {
      const hit = rayHit(head, [at, 1, z[0] + ((z[1] - z[0]) * under * k) / ROWS], [0, -1, 0]);
      if (!hit) return false;
      const t = skin.nearestTriangle(hit) * 3;
      return [0, 1, 2].every((c) => Math.max(...colourAt(head, head.indices[t + c] ?? 0)) < BLACK);
    };
    if (Array.from({ length: ROWS }, (_, k) => k).some(black)) seen++;
  }
  return seen / SLICES;
}

const SLICES = 8;
const ROWS = 60;
/** A lip's line, not a shaded cheek: linear. */
const BLACK = 0.013;
