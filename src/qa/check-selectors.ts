// Chain gate: every part selector of a recipe's built-in checks (`touches`, `clear`, `noOverlap`)
// matches some part at some LOD. Per LOD a check over a missing part is skipped on purpose (a part
// gated behind ctx.lod has nothing to touch there), so a typo ('lanturn') would pass every LOD;
// across the chain it cannot hide. Judged only when LOD0, where detail lives, is in the chain.

import { type CompiledAsset, closestName, nameList, worldMeshes } from '../core/index.ts';
import { selectorsOf } from './checks.ts';
import { glob } from './inspect.ts';
import type { LodGate } from './lods.ts';
import type { Finding } from './types.ts';

const partNames = (a: CompiledAsset): string[] => [...worldMeshes(a.parts).keys()];

export const checkSelectors: LodGate = (lods) => {
  if (!lods.some((a) => a.lod === 0)) return [];
  const names = [...new Set(lods.flatMap(partNames))];
  const wanted = [...new Set((lods[0]?.checks ?? []).flatMap((c) => [...selectorsOf(c)]))];
  return wanted
    .filter((s) => !names.some((n) => glob(s).test(n)))
    .map((s): Finding => {
      const near = closestName(s, names);
      return {
        gate: 'check',
        code: 'T3D_QA_CHECK',
        message: `check selector '${s}' matches no part at any LOD: the check tests nothing`,
        fix: `${near ? `did you mean '${near}'? ` : ''}Fix the name in the recipe's \`checks\` (a selector is a part name or a glob like 'wheel_*'); the parts are: ${nameList(names) || 'none'}`,
      };
    });
};
