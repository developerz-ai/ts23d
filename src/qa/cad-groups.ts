// Plane groups for the cad-tree.ts tree: the triangles of one big planar B-rep face get an id of
// their own so the tree splits them off into a subtree first (cad-prune.ts then skips the whole
// face at once), and the split point between groups within a node's slots.

/** Triangles in one plane this many or more keep a subtree of their own. */
const GROUP = 32;

/**
 * Plane group per triangle: the triangles of one big planar face share an id (normal to 1e-3,
 * offset to 0.1 mm: it shapes the tree, cad-prune.ts decides); the rest share the last id, n.
 */
export function planeGroups(plane: Float64Array, n: number): Int32Array {
  const key: string[] = [];
  const size = new Map<string, number>();
  for (let t = 0; t < n; t++) {
    const [x, y, z, d] = [0, 1, 2, 3].map((k) => plane[t * 4 + k] ?? 0) as [
      number,
      number,
      number,
      number,
    ];
    const len = Math.sqrt(x * x + y * y + z * z);
    const k = len > 0 ? [x, y, z].map((v) => Math.round((v / len) * 1e3)).join() : '';
    key.push(len > 0 ? `${k},${Math.round((d / len) * 1e4)}` : '');
    size.set(key[t] ?? '', (size.get(key[t] ?? '') ?? 0) + 1);
  }
  const ids = new Map<string, number>();
  return Int32Array.from(key, (k) => {
    if (k === '' || (size.get(k) ?? 0) < GROUP) return n;
    const id = ids.get(k) ?? ids.size;
    ids.set(k, id);
    return id;
  });
}

/** Slot count of the left child when [start, start + count) spans several plane groups: the
 *  group boundary nearest the middle; 0 when it is one group (split in space). */
export function groupSplit(
  group: Int32Array,
  order: Int32Array,
  start: number,
  count: number,
): number {
  let best = 0;
  for (let s = start + 1; s < start + count; s++)
    if (group[order[s] ?? 0] !== group[order[s - 1] ?? 0]) {
      const at = s - start;
      if (best === 0 || Math.abs(at - count / 2) < Math.abs(best - count / 2)) best = at;
    }
  return best;
}
