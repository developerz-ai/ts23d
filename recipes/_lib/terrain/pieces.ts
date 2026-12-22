// A measure for tests: the pieces a mesh falls into, joined over corners at one point.

import type { Mesh } from '@developerz.ai/ts23d';

/** Triangle count of each connected piece of `m`, largest first. */
export function pieceSizes(m: Mesh): number[] {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    return r;
  };
  const key = (v: number): string =>
    [0, 1, 2].map((c) => Math.round((m.positions[v * 3 + c] ?? 0) * 1e3)).join();
  const corners = Array.from(m.indices, key);
  for (let t = 0; t < corners.length; t += 3)
    for (const k of [1, 2]) root.set(find(corners[t + k] ?? ''), find(corners[t] ?? ''));
  const size = new Map<string, number>();
  for (let t = 0; t < corners.length; t += 3) {
    const r = find(corners[t] ?? '');
    size.set(r, (size.get(r) ?? 0) + 1);
  }
  return [...size.values()].sort((a, b) => b - a);
}
