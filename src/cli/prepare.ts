// What a process must provide before it loads and compiles recipes: the local caches the library
// itself never reads from disk.

import { provideTextures } from '../material/index.ts';
import { provideImports } from '../neural/index.ts';
import { loadImportCache } from './import-cache.ts';
import { loadTextureCache } from './texture-cache.ts';

/** `paints`: something will be painted, so the CC0 textures are read too. */
export async function prepare(paints: boolean): Promise<void> {
  if (paints) provideTextures(await loadTextureCache());
  provideImports(await loadImportCache());
}
