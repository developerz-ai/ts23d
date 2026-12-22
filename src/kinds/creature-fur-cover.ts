// How many strand cards the kind's own coat may cost. A density per m² alone grows with the animal: a
// horse's default coat took 60 000 triangles and put the whole animal over its budget. Past a wolf's
// size the cards stay as many and grow instead. A density the author gives stands as it is, at the
// cards' own size; the other one is fitted all the same.

import type { Mesh, Vec3 } from '../core/index.ts';
import { v3 } from './creature-curve.ts';

/** Undercoat cards and guard hairs per m² at LOD0 where the author gives none. */
export const [UNDERCOAT, GUARD] = [1740, 520] as const;

/** Skin that takes those densities whole, m²: a wolf's body has 1.6, its head 0.22. */
const FULL = { body: 2, head: 0.3 } as const;

function area(m: Mesh): number {
  const at = (i: number): Vec3 => {
    const v = (m.indices[i] ?? 0) * 3;
    return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
  };
  let sum = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = at(t);
    sum += v3.len(v3.cross(v3.sub(at(t + 1), a), v3.sub(at(t + 2), a))) / 2;
  }
  return sum;
}

export interface Cover {
  /** The densities to lay, where they differ from the asked ones. */
  readonly cards: { readonly density?: number; readonly guard?: number };
  /** Every card's width × this, and on the body its length: up to a third for the skin left between
   *  fewer cards. */
  readonly larger: number;
}

export function covering(
  asked: { readonly density?: number; readonly guard?: number },
  skin: Mesh,
  on: keyof typeof FULL,
): Cover {
  const share = FULL[on] / Math.max(1e-9, area(skin));
  if (share >= 1) return { cards: {}, larger: 1 };
  const [under, over] = [asked.density === undefined, asked.guard === undefined];
  return {
    cards: {
      ...(under ? { density: UNDERCOAT * share } : {}),
      ...(over ? { guard: GUARD * share } : {}),
    },
    larger: under && over ? Math.min(4 / 3, 1 / Math.sqrt(share)) : 1,
  };
}
