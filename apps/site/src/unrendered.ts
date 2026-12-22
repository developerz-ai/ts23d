// Items for recipes with no committed renders yet: the compile worker imports just those modules
// and says which assets they export. Never needed on the published site, where every recipe has them.

import { catalog } from './compile.ts';
import { type Item, toItem } from './item.ts';

export async function unrenderedItems(folders: readonly string[]): Promise<Item[]> {
  const entries = await catalog(folders.map((f) => `${f}/${f}.ts`));
  return entries.map(({ asset, file }) =>
    toItem({ ...asset, folder: file.split('/')[0] ?? asset.name, file, media: null }),
  );
}
