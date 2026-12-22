// Part names a recipe writes in strings, checked against the parts of LOD0, where detail lives:
// a slip in `clearOf`, `glow` or `gaps` is silent otherwise (a lamp that never lights). Only a
// near miss of a real part fails, because a family shares its lists with variants that lack the
// part. Measures, joints, `connect.to` and checks have their own QA gates.

import type { CompiledAsset } from './definition.ts';
import { Ts23dError } from './errors.ts';
import type { Part } from './part.ts';
import { picks } from './section.ts';
import { closestName } from './suggest.ts';

type Named = Pick<CompiledAsset, 'name' | 'glow' | 'gaps'>;

/** 'wheel_3' and 'wheel_0', 'lamp_l' and 'lamp_r': another instance, never a slip. */
const withoutIndex = (name: string): string =>
  name
    .split('_')
    .filter((word) => !/^(\d+|[a-z])$/.test(word))
    .join('_')
    .replace(/\d+$/, '');

/** The part a selector missed by a slip; a glob is compared by its literal start. */
function nearMiss(selector: string, names: readonly string[]): string | undefined {
  const stem = selector.split(/[*?]/)[0] ?? '';
  const heads = stem === selector ? names : names.map((n) => n.slice(0, Math.max(3, stem.length)));
  const near = closestName(stem, heads);
  if (near === undefined || withoutIndex(near) === withoutIndex(stem)) return undefined;
  return names[heads.indexOf(near)];
}

/** Throws T3D_PART_UNKNOWN for a selector that is one slip away from a part of `parts` (LOD0). */
export function checkSelectors(asset: Named, parts: readonly Part[]): void {
  const names = parts.map((p) => p.name);
  const known = new Set(names);
  const check = (where: string, list: readonly string[]): void => {
    for (const s of list) {
      if (known.has(s) || names.some((n) => picks(s, n))) continue;
      const near = nearMiss(s, names);
      // Listed beside the part it resembles: both names are meant.
      if (near === undefined || list.some((other) => picks(other, near))) continue;
      throw new Ts23dError('T3D_PART_UNKNOWN', {
        cause: `${where} in '${asset.name}' names '${s}', which is no part (did you mean '${near}'?)`,
        fix: `write '${near}', or drop '${s}' from the list`,
      });
    }
  };
  for (const p of parts) if (p.clearOf) check(`clearOf of part '${p.name}'`, p.clearOf);
  for (const g of asset.glow ?? []) check('glow', g.parts);
  for (const g of asset.gaps ?? []) check('gaps', g.parts);
}
