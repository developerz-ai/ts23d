// Vertices that share a cell of a fixed grid, numbered in order of first appearance: how shells
// find the triangles that touch (shells.ts) and hulls drop repeated points (hull-cap.ts). An
// open-addressing table over the three rounded coordinates; no strings, since a mass or collider
// pass reads every vertex of the asset several times.

export interface GridWeld {
  /** Per vertex: the number of its cell. */
  readonly ids: Uint32Array;
  /** Per cell: the first vertex in it. */
  readonly first: readonly number[];
}

/** The slot of a table of `size` (a power of two) where the search for a cell begins. Mixed twice: a
 *  regular grid is all multiples of its step, and one that is a power of two leaves every low bit, the
 *  ones that pick the slot, at zero. */
export function slotOf(x: number, y: number, z: number, size: number): number {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 15)) & (size - 1);
}

/** `cells` per metre: 1e4 is a 0.1 mm grid. */
export function gridWeld(positions: Float32Array, cells: number): GridWeld {
  const n = Math.floor(positions.length / 3);
  const at = new Float64Array(n * 3);
  for (let i = 0; i < at.length; i++) at[i] = Math.round((positions[i] ?? 0) * cells);
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const ids = new Uint32Array(n);
  const first: number[] = [];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [at[i * 3] ?? 0, at[i * 3 + 1] ?? 0, at[i * 3 + 2] ?? 0];
    let slot = slotOf(x, y, z, size);
    for (;;) {
      const id = table[slot] ?? -1;
      if (id < 0) {
        table[slot] = first.length;
        ids[i] = first.length;
        first.push(i);
        break;
      }
      const v = (first[id] ?? 0) * 3;
      if (at[v] === x && at[v + 1] === y && at[v + 2] === z) {
        ids[i] = id;
        break;
      }
      slot = (slot + 1) & (size - 1);
    }
  }
  return { ids, first };
}
