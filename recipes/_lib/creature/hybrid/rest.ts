// What a model-built animal's Blender paint step and its mend after the import both speak of: the
// bones of the rest pose the maps are painted in, and a scar cut into them.

import { type ModelRig, Ts23dError, type Vec3 } from '@developerz.ai/ts23d';
import type { Stroke } from './noise.ts';

export interface RestBone {
  readonly head: Vec3;
  readonly tail: Vec3;
}

/** The rest skeleton by name: the pose the maps are painted in. */
export function bonesOf(rig: Pick<ModelRig, 'target' | 'fitted'>): (name: string) => RestBone {
  const rest = new Map((rig.target ?? rig.fitted).map((b) => [b.name, b]));
  return (name) => {
    const b = rest.get(name);
    if (!b)
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `the fitted rig has no bone '${name}'`,
        fix: 'name a bone of the creature plan (kinds `creaturePlan`)',
      });
    return b;
  };
}

/** A scar as a paint body cuts it: hairless skin, and the darkened lip round it. */
export interface Cut {
  readonly skin: Stroke;
  readonly lip: Stroke;
}
