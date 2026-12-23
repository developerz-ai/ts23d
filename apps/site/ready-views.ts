// Builds the views that a visitor waits for longest, for the published gallery: what the page of a slow
// asset opens on, and the full detail behind its button. The page's own worker compiles them
// (browser-run.ts), so a visitor gets the bytes their browser would have made. Run after `site:build` by
// .github/workflows/pages.yml: `bun run site:ready [asset…]` writes dist/ready/ (src/ready-made.ts reads
// it). An asset that fails is left out with a warning: its page compiles it, and says what is wrong.

import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asked, compileInBrowser, RECIPES } from './browser-run.ts';
import { Media } from './media.ts';
import type { BuildResult, Lod } from './src/compile-protocol.ts';
import { itemsOf } from './src/item.ts';
import { isHeavy, startLod } from './src/lod-policy.ts';
import { READY, readyName } from './src/ready-made.ts';
import { subjectOf } from './src/subject.ts';
import { viewOf } from './src/tier-toggle.ts';

/** Whether a view is worth its file: it takes clearly longer to compile than to fetch at 20 Mbit/s. */
const worthIt = (ms: number, bytes: number): boolean => ms > 1500 + bytes / 2500;
/** Time a folder's views may take, ms. */
const DEADLINE = 5 * 60_000;

/** What the pages open on, one entry for each asset shown: a pair's page opens on the hybrid. */
export async function openingViews(
  only: readonly string[] = [],
  recipes = RECIPES,
): Promise<Asked[]> {
  const media = new Media(recipes, '/', null);
  await media.load();
  const items = itemsOf(media.entries);
  const views = new Map<string, Asked>();
  for (const { name } of items) {
    const view = viewOf(name, null, items, media.neural);
    if (!view || (only.length > 0 && !only.includes(name))) continue;
    const s = subjectOf(view, media.neural);
    const lods: Lod[] = isHeavy(s) ? [startLod(s), 0] : [startLod(s)];
    views.set(s.name, { folder: view.item.folder, assets: [s.name], lods });
  }
  return [...views.values()];
}

/** Compiles `views` into `out` and lists there those that are `worth` their file. */
export async function writeReady(
  views: readonly Asked[],
  out: string,
  o: { readonly worth?: typeof worthIt; readonly recipes?: string } = {},
): Promise<{ readonly hashes: Readonly<Record<string, string>>; readonly failed: string[] }> {
  const { worth = worthIt, recipes = RECIPES } = o;
  const made = await mkdtemp(join(tmpdir(), 'ts23d-ready-'));
  const failed: string[] = [];
  try {
    const left = [...views];
    const lane = async (): Promise<void> => {
      for (let v = left.shift(); v; v = left.shift()) {
        try {
          const { compiled } = await compileInBrowser([v], {
            node: Bun.which('node'),
            deadline: DEADLINE,
            recipes,
            keep: (request) => {
              const name = readyName(request);
              return name === null ? undefined : join(made, name);
            },
          });
          for (const c of compiled)
            if (c.error) failed.push(`${c.asset} LOD${c.lod}: ${c.error.split('\n')[0]}`);
        } catch (error) {
          failed.push(`${v.assets.join(', ')}: ${error instanceof Error ? error.message : error}`);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, lane));
    const hashes: Record<string, string> = {};
    await rm(out, { recursive: true, force: true });
    await mkdir(out, { recursive: true });
    for (const file of (await readdir(made)).filter((f) => f.endsWith('.json')).sort()) {
      const { ms } = (await Bun.file(join(made, file)).json()) as Omit<BuildResult, 'glb'>;
      const name = file.slice(0, -'.json'.length);
      const packed = Bun.gzipSync(await Bun.file(join(made, `${name}.glb`)).bytes(), { level: 9 });
      if (!worth(ms, packed.length)) continue;
      const about = await Bun.file(join(made, file)).bytes();
      const sha = new Bun.CryptoHasher('sha256').update(packed).update(about).digest('hex');
      const hash = sha.slice(0, 12);
      await Bun.write(join(out, `${name}.${hash}.glb.gz`), packed);
      await Bun.write(join(out, `${name}.${hash}.json`), about);
      hashes[name] = hash;
    }
    await Bun.write(join(out, 'index.json'), JSON.stringify(hashes));
    return { hashes, failed };
  } finally {
    await rm(made, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const out = join(import.meta.dir, 'dist', READY);
  if (!(await Bun.file(join(import.meta.dir, 'dist/index.html')).exists())) {
    console.error('no gallery in apps/site/dist. fix: bun run site:build');
    process.exit(1);
  }
  const { hashes, failed } = await writeReady(await openingViews(process.argv.slice(2)), out);
  let bytes = 0;
  for (const [name, hash] of Object.entries(hashes)) {
    const { size } = await stat(join(out, `${name}.${hash}.glb.gz`));
    bytes += size;
    console.log(`${name}  ${(size / 1e6).toFixed(1)} MB`);
  }
  for (const f of failed) console.log(`::warning::not ready-made, ${f}`);
  console.log(
    `${Object.keys(hashes).length} ready-made views, ${(bytes / 1e6).toFixed(0)} MB, in ${out}`,
  );
}
