// What a creature is before any of it is sculpted: the validated spec's skeleton and its biology.
// One per asset: every LOD builds the same animal.

import { Ts23dError } from '../core/index.ts';
import { type Biology, biology } from './creature-biology.ts';
import type { Bones } from './creature-bones.ts';
import { checkCreature } from './creature-check.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

export interface CreaturePlan {
  readonly bones: Bones;
  readonly biology: Biology;
}

/** Validated spec + skeleton + biology; throws T3D_RECIPE_INVALID on an impossible animal. */
export function creaturePlan(spec: CreatureSpec): CreaturePlan {
  const s = checkCreature(spec);
  const bones = bonesOf(s);
  const bio = biology(s, bones);
  const first = bio.findings[0];
  if (first)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `creature: ${first.message}`,
      fix: first.fix,
    });
  return { bones, biology: bio };
}
