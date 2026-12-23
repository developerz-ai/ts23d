// Bodies that cannot show the back of a face to anyone outside, proved without a picture: closed,
// clear of themselves and wound outward. The skin of such a body parts space in two, and its fronts
// all face the outer part: every line of sight enters through a front, and what it meets of the
// body's backs lies behind that, whatever other bodies stand in or through it. Closed and outward
// is not enough: a body that crosses itself may be outward as a whole and have a lobe turned inside
// out. What is not proved here, backs.ts looks at.

import { embeddedOutward } from './backs-embedded.ts';
import type { Mesh } from './mesh.ts';
import type { Vec3 } from './vec.ts';

/** Corners this near along an axis are one, as a share of how far the mesh reaches along it: two
 *  steps of a 32-bit coordinate, the rounding of a seam computed from either end. */
const GRAIN = 1 / 4_194_304;
/** The grain is at most this share of the asset's extent, or nothing is proved: a hundredth of a
 *  pixel of the widest picture, too thin a crack to see a back through. */
const FINE = 1 / 48_000;

/** Id of each vertex: the first in the same grain. Null when a grain is no small thing beside an
 *  asset `extent` across: a small one far from its origin. */
function places(P: Float32Array, extent: Vec3): Int32Array | null {
  const grain = [0, 0, 0];
  for (let i = 0; i < P.length; i++) {
    const x = Math.abs(P[i] ?? 0);
    if (!(x < Infinity)) return null;
    if (x > (grain[i % 3] ?? 0)) grain[i % 3] = x;
  }
  for (const k of [0, 1, 2] as const) {
    const g = (grain[k] ?? 0) * GRAIN;
    if (g > extent[k] * FINE) return null;
    grain[k] = g || 1;
  }
  const n = P.length / 3;
  const cells = new Int32Array(P.length);
  for (let i = 0; i < P.length; i++) cells[i] = Math.round((P[i] ?? 0) / (grain[i % 3] ?? 1));
  const ids = new Int32Array(n);
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [cells[i * 3] ?? 0, cells[i * 3 + 1] ?? 0, cells[i * 3 + 2] ?? 0];
    const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    let slot = (h ^ (h >>> 15)) & (size - 1);
    for (let at = table[slot] ?? -1; at >= 0; at = table[slot] ?? -1) {
      if (cells[at * 3] === x && cells[at * 3 + 1] === y && cells[at * 3 + 2] === z) break;
      slot = (slot + 1) & (size - 1);
    }
    if ((table[slot] ?? -1) < 0) table[slot] = i;
    ids[i] = table[slot] ?? i;
  }
  return ids;
}

/** Bodies of the mesh as lists of triangles (first corners): neighbours share an edge they run
 *  opposite ways. Null when an edge has not exactly two faces. With one the mesh is open there; with
 *  more, which two belong together cannot be told from their order, and a wrong pair joins a body
 *  turned inside out to a larger one that hides it from the volume. */
function closedBodies({ indices: I, positions: P }: Mesh, ids: Int32Array): number[][] | null {
  const n = ids.length;
  const link = new Map<number, number>();
  const root = (t: number): number => {
    let r = t;
    for (let up = link.get(r) ?? r; up !== r; up = link.get(r) ?? r) r = up;
    link.set(t, r);
    return r;
  };
  const onePlace = (i: number, j: number): boolean =>
    [0, 1, 2].every((k) => P[(I[i] ?? 0) * 3 + k] === P[(I[j] ?? 0) * 3 + k]);
  /** The triangle that runs along each edge a → b. */
  const runs = new Map<number, number>();
  let open = 0;
  const all: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const at = [0, 1, 2].map((k) => ids[I[t + k] ?? 0] ?? 0);
    const [a = 0, b = 0, c = 0] = at;
    if (a === b || b === c || c === a) {
      // Two corners in one place: its edges cancel, and it covers nothing. In one grain, it does.
      if (onePlace(t, t + 1) || onePlace(t + 1, t + 2) || onePlace(t + 2, t)) continue;
      return null;
    }
    all.push(t);
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      // Of three faces at an edge, two run along it the same way.
      if (runs.has(p * n + q)) return null;
      runs.set(p * n + q, t);
      const other = runs.get(q * n + p);
      if (other === undefined) open++;
      else {
        open--;
        link.set(root(t), root(other));
      }
    }
  }
  if (open > 0) return null;
  const bodies = new Map<number, number[]>();
  for (const t of all) {
    const r = root(t);
    const body = bodies.get(r);
    if (body) body.push(t);
    else bodies.set(r, [t]);
  }
  return [...bodies.values()];
}

/** Every body of the meshes is closed, clear of itself and wound outward: nobody outside sees a back,
 *  in a picture of an asset `extent` metres across. False says only that it is not proved. */
export function showsNoBack(meshes: readonly Mesh[], extent: Vec3): boolean {
  // All of them closed first, the smallest before the rest: what fails fails cheaply.
  const checked: Array<() => boolean> = [];
  for (const mesh of [...meshes].sort((a, b) => a.indices.length - b.indices.length)) {
    const ids = places(mesh.positions, extent);
    const bodies = ids && closedBodies(mesh, ids);
    if (!bodies) return false;
    checked.push(() => bodies.every((b) => embeddedOutward(mesh, ids, b)));
  }
  return checked.every((ok) => ok());
}
