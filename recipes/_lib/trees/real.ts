// `real` for a tree whose root flare is its own part standing on the ground: the total height runs from
// the foot of `roots`, not from the bottom of the bole above it (`treeReal` measures trees whose flare
// is buried, and would pass one a metre too tall).

import { type RealDimensions, treeReal } from '@developerz.ai/ts23d';

export function rootedReal(o: Parameters<typeof treeReal>[0]): RealDimensions {
  const real = treeReal(o);
  return {
    ...real,
    measures: (real.measures ?? []).map((m) =>
      m.axis === 'z' ? { ...m, parts: ['roots', ...(m.parts ?? [])] } : m,
    ),
  };
}
