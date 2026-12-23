// Does a ray meet a triangle of the tree? The one question a viewer's line of sight asks: is there
// anything between this skin and the outside.

import type { Bounds, Vec3 } from '../core/index.ts';
import { type BvhNodes, buildBvh, STACK_DEPTH } from './bvh-build.ts';

const stack = new Int32Array(STACK_DEPTH);
const lo: [number, number, number] = [0, 0, 0];
const hi: [number, number, number] = [0, 0, 0];

/** The ray from `p` along `d` meets the box `lo`–`hi`. */
function meetsBox(lo: Vec3, hi: Vec3, p: Vec3, d: Vec3): boolean {
  let near = 0;
  let far = Infinity;
  for (let k = 0; k < 3; k++) {
    const way = d[k] ?? 0;
    const a = (lo[k] ?? 0) - (p[k] ?? 0);
    const b = (hi[k] ?? 0) - (p[k] ?? 0);
    if (Math.abs(way) < 1e-12) {
      if (a > 0 || b < 0) return false;
      continue;
    }
    near = Math.max(near, Math.min(a / way, b / way));
    far = Math.min(far, Math.max(a / way, b / way));
  }
  return near <= far;
}

/** The ray meets the box grown by `skin`: worth asking its tree. Most boxes lie behind the ray or to
 *  one side of it, which the first two tests settle. */
export function rayMeets(b: Bounds, p: Vec3, d: Vec3, skin: number): boolean {
  for (let k = 0; k < 3; k++) {
    const way = d[k] ?? 0;
    lo[k] = (b.min[k] ?? 0) - skin;
    hi[k] = (b.max[k] ?? 0) + skin;
    if (way >= 0 ? (hi[k] ?? 0) < (p[k] ?? 0) : (lo[k] ?? 0) > (p[k] ?? 0)) return false;
  }
  return meetsBox(lo, hi, p, d);
}

/** A tree over boxes: each stands in it as the triangle of its two far corners. */
export const boxTree = (boxes: readonly Bounds[]): BvhNodes =>
  buildBvh(Float32Array.from(boxes.flatMap((b) => [...b.min, ...b.max, ...b.min])));

/** The number of a box that `ask` says yes to, the first the walk through the tree comes to: not the
 *  nearest. Only boxes near the ray are asked about, grown by `skin`, some of them beside it: `ask`
 *  decides for itself whether its box is met. */
export function boxMet(
  { box, count, link, order }: BvhNodes,
  p: Vec3,
  d: Vec3,
  skin: number,
  ask: (i: number) => boolean,
): number | undefined {
  // Its own list: `ask` may walk a tree too.
  const open = order.length > 0 ? [0] : [];
  for (let node = open.pop(); node !== undefined; node = open.pop()) {
    const at = (k: number): number => box[node * 6 + k] ?? 0;
    const bounds = { min: [at(0), at(1), at(2)], max: [at(3), at(4), at(5)] } as const;
    if (!rayMeets(bounds, p, d, skin)) continue;
    const c = count[node] ?? 0;
    const s = link[node] ?? 0;
    if (c === 0) open.push(s, node + 1);
    for (let q = s; q < s + c; q++) if (ask(order[q] ?? 0)) return order[q];
  }
  return undefined;
}

/**
 * True when the ray from `p` along the unit vector `d` meets a triangle past `skin` metres, or one
 * within `skin` that shows its front to whoever looks back along the ray: the other face of a
 * two-sided card.
 */
export function covered(tree: BvhNodes, p: Vec3, d: Vec3, skin: number): boolean {
  const { tri: T, box, count, link, order } = tree;
  if (order.length === 0) return false;
  // Boxes are met from a little behind `p`: a face in the skin may lie on either side of it.
  const from: Vec3 = [p[0] - d[0] * skin, p[1] - d[1] * skin, p[2] - d[2] * skin];
  let top = 1;
  stack[0] = 0;
  while (top > 0) {
    const node = stack[--top] ?? 0;
    const o = node * 6;
    lo[0] = box[o] ?? 0;
    lo[1] = box[o + 1] ?? 0;
    lo[2] = box[o + 2] ?? 0;
    hi[0] = box[o + 3] ?? 0;
    hi[1] = box[o + 4] ?? 0;
    hi[2] = box[o + 5] ?? 0;
    if (!meetsBox(lo, hi, from, d)) continue;
    const c = count[node] ?? 0;
    const s = link[node] ?? 0;
    if (c === 0) {
      stack[top++] = s;
      stack[top++] = node + 1;
      continue;
    }
    for (let q = s * 9; q < (s + c) * 9; q += 9) {
      const ax = T[q] ?? 0;
      const ay = T[q + 1] ?? 0;
      const az = T[q + 2] ?? 0;
      const ux = (T[q + 3] ?? 0) - ax;
      const uy = (T[q + 4] ?? 0) - ay;
      const uz = (T[q + 5] ?? 0) - az;
      const vx = (T[q + 6] ?? 0) - ax;
      const vy = (T[q + 7] ?? 0) - ay;
      const vz = (T[q + 8] ?? 0) - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const facing = nx * d[0] + ny * d[1] + nz * d[2];
      if (Math.abs(facing) < 1e-15) continue;
      const wx = p[0] - ax;
      const wy = p[1] - ay;
      const wz = p[2] - az;
      const t = -(nx * wx + ny * wy + nz * wz) / facing;
      if (t < -skin || (t <= skin && facing <= 0)) continue;
      // Barycentrics from the moments of the ray about the edges.
      const cx = wy * d[2] - wz * d[1];
      const cy = wz * d[0] - wx * d[2];
      const cz = wx * d[1] - wy * d[0];
      const b = -(vx * cx + vy * cy + vz * cz) / facing;
      const g = (ux * cx + uy * cy + uz * cz) / facing;
      if (b >= 0 && g >= 0 && b + g <= 1) return true;
    }
  }
  return false;
}
