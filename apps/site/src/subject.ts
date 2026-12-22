// What gets compiled and shown: an asset by name, its recipe entry file, its committed weights (for
// the LOD it opens at) and, on the model tier, the committed model outputs it compiles with.

import type { NeuralRef } from './compile-protocol.ts';
import type { Item } from './item.ts';
import type { Weighed } from './lod-policy.ts';
import type { MediaNeural } from './media-types.ts';
import type { View } from './tier-toggle.ts';

export interface Subject extends Weighed {
  readonly name: string;
  readonly file: string;
  readonly neural?: NeuralRef;
}

export function subjectOf(
  { item, tier }: Pick<View<Item>, 'item' | 'tier'>,
  neural: Readonly<Record<string, readonly MediaNeural[]>>,
): Subject {
  const records = tier === 'models' ? (neural[item.folder] ?? []) : [];
  return {
    name: item.name,
    kind: item.kind,
    tags: item.tags,
    triangles: item.media?.triangles ?? [],
    file: item.file,
    ...(records.length ? { neural: { recipe: item.folder, dirs: records.map((n) => n.dir) } } : {}),
  };
}
