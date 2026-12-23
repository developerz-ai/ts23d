// Sawn wood, one full-length board to a box: planks, posts, jambs, battens. The library's `wood` and `pine`
// strips are floors, whose boards end every metre or so, and those ends stood in the middle of them.

import { type BoxOptions, box, type Mesh } from '@developerz.ai/ts23d';
import { asBoard } from './long-boards.ts';

/** `box` as board number `i`: the grain runs down its longest side, on every face but the two ends. */
export function board(o: BoxOptions, i: number): Mesh {
  const axes = ([0, 1, 2] as const).toSorted((a, b) => o.size[b] - o.size[a]);
  const [run, wide, thick] = [axes[0] ?? 0, axes[1] ?? 1, axes[2] ?? 2];
  const at = o.at ?? [0, 0, 0];
  const low = (k: 0 | 1 | 2): number => at[k] - (k === 2 ? 0 : o.size[k] / 2);
  const [w, d] = [o.size[wide], o.size[thick]];
  return asBoard(box(o), i, w, (p, n) => {
    const [x, y, z] = [p[run], (p[wide] - low(wide)) / w, p[thick] - low(thick)];
    if (Math.abs(n[run]) > 0.9) return [z, y];
    // An edge goes on where the broad face stops.
    if (Math.abs(n[wide]) > 0.9) return [x, y > 0.5 ? 1 - (d - z) / w : (d - z) / w];
    return [x, y];
  });
}
