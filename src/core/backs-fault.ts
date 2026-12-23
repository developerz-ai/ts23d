// When a back is a fault, and the words for it: the `backs` gate and the review pack's warning say
// the same of the same views (backs.ts counts them).

import type { BackPart, BackView } from './backs.ts';

/** More of the asset's pixels than this showing backs, in any view: a hole one sees at a glance. */
export const BACKS_LIMIT = 0.01;

export const BACKS_FIX =
  "READ backs.png of `bun run t3d review`. Turn the winding, close the shell or give it an inside of its own; a thin sheet: `doubleSided: true` (planar, tiled, cell), or merge it with a turned copy. Only a side that is always covered in use may stay: gaps: [{ parts: ['<part>'], why: 'the next module stands here', open: true }]";

export interface BackFault {
  readonly part: string;
  readonly message: string;
}

const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;

/** The parts to repair in one LOD: each once, in the view that shows most of its back. */
export function backFaults(views: readonly BackView[]): BackFault[] {
  const worst = new Map<string, { view: BackView; p: BackPart; seen: string[] }>();
  for (const view of views) {
    if (view.share <= BACKS_LIMIT) continue;
    const open = view.parts.filter((p) => p.why === undefined);
    // Several small ones can pass the limit together: the largest stands for them.
    for (const p of open.filter((q, i) => i === 0 || q.share > BACKS_LIMIT)) {
      const w = worst.get(p.part);
      const seen = [...(w?.seen ?? []), view.view];
      worst.set(p.part, w && w.p.share >= p.share ? { ...w, seen } : { view, p, seen });
    }
  }
  return [...worst.values()]
    .sort((a, b) => b.p.share - a.p.share)
    .map(({ view, p, seen }) => {
      const also = seen.filter((v) => v !== view.view);
      const small = p.share <= BACKS_LIMIT ? `, one of several: ${pct(view.share)} in all` : '';
      return {
        part: p.part,
        message: `'${p.part}' shows its back: ${pct(p.share)} of the asset in ${view.view}${small}, at (${p.at.map((v) => v.toFixed(2)).join(', ')}) m${
          also.length ? `; too much in ${also.join(', ')} as well` : ''
        }. An engine draws no backs: there one sees through it, to a far wall or nothing, which our renders do not show`,
      };
    });
}
