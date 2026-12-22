// What the first page may load. Follows the static imports (a dynamic `import()` is a later chunk)
// from an entry, as the bundler does, and refuses the heavy ones.

import { expect, test } from 'bun:test';
import { dirname, join, relative } from 'node:path';

const HEAVY = /^(three(\/|$)|@developerz\.ai\/ts23d)/;
const STATIC = /(?:^|\n)\s*(?:import|export)\s+(type\s)?(?:[^'";]*?from\s+)?'([^']+)'/g;
const GLOB = /import\.meta\.glob/;

/** Every module `entry` loads with it, and each heavy import on the way (`file → package`). */
async function firstLoad(entry: string): Promise<{ files: string[]; heavy: string[] }> {
  const seen = new Set<string>();
  const heavy: string[] = [];
  const queue = [join(import.meta.dir, entry)];
  for (const file of queue) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.endsWith('.ts')) continue;
    const text = await Bun.file(file).text();
    const name = relative(import.meta.dir, file);
    if (GLOB.test(text)) heavy.push(`${name} → import.meta.glob`);
    for (const [, type, from = ''] of text.matchAll(STATIC)) {
      if (type) continue;
      if (HEAVY.test(from)) heavy.push(`${name} → ${from}`);
      if (from.startsWith('.')) queue.push(join(dirname(file), from));
    }
  }
  return { files: [...seen].map((f) => relative(import.meta.dir, f)), heavy };
}

test('the walk sees what it must refuse: the viewer does load three.js', async () => {
  expect((await firstLoad('viewer.ts')).heavy).toContain('viewer.ts → three');
});

test('the home page loads neither three.js, nor the library, nor the list of recipe files', async () => {
  const { files, heavy } = await firstLoad('main.ts');
  expect(files).toContain('gallery.ts');
  expect(files).not.toContain('asset-page.ts');
  expect(heavy).toEqual([]);
});

test('an asset’s page shows its facts and downloads before any of them', async () => {
  const { files, heavy } = await firstLoad('asset-page.ts');
  expect(files).toContain('compile.ts');
  expect(heavy).toEqual([]);
});
