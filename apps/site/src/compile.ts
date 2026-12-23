// Page-side compile client: asks the worker pool for GLB bytes, manifests and painted sheets, and
// caches the answers. The main thread never runs the recipe compiler, and this module never loads
// three.js (`load-built.ts` turns bytes into a scene), so a download costs only the worker. A build
// nobody needs any more (the visitor left a 20-second sculpt) can be cancelled.

import { ByteCache } from './byte-cache.ts';
import type {
  Ask,
  BuildRequest,
  BuildResult,
  CatalogEntry,
  Lod,
  Manifest,
  NeuralRef,
  Sheet,
  SheetSize,
  Target,
} from './compile-protocol.ts';
import { ReadyMade } from './ready-made.ts';
import { CancelledError, WorkerPool } from './worker-pool.ts';

export type {
  AssetInfo,
  BuildRequest,
  BuildResult,
  Lod,
  Manifest,
  Medium,
  NeuralRef,
  PartInfo,
  Sheet,
  Target,
} from './compile-protocol.ts';

export const LODS: readonly Lod[] = [0, 1, 2];

const pool = new WorkerPool();

/** GLBs kept for a revisit or a download, least recent out: LOD0 of a heavy asset is over 30 MB. */
const builds = new ByteCache<BuildResult>(96 * 1024 * 1024, (b) => b.glb.byteLength);
/** How to stop each build still running, by cache key. */
const running = new Map<string, () => void>();
const readyMade = new ReadyMade(import.meta.env.BASE_URL);
/** What the sheet of each asset shown is painted with, by cache key: whichever worker paints it need
 *  not compile the asset again. */
const looks = new Map<string, Pick<BuildResult, 'materials' | 'regions'>>();

/** Cache key: asset names are unique, so the entry file is not part of the identity. */
const targetKey = (t: Target): string =>
  t.kind === 'recipe' ? `recipe:${t.name}${t.neural ? '+models' : ''}` : JSON.stringify(t);

const keyOf = (r: BuildRequest): string =>
  `${targetKey(r.target)}@${r.lod}${r.keepParts ? '+parts' : ''}${r.animations === false ? '-anim' : ''}`;

const ask = (body: Ask) => pool.ask(body).answer;

/** The assets of these entry modules, as plain metadata. Recipes are imported in the worker only. */
export const catalog = (files: readonly string[]): Promise<readonly CatalogEntry[]> =>
  ask({ list: files }) as Promise<readonly CatalogEntry[]>;

const manifests = new Map<string, Promise<Manifest>>();

/** The CLI's manifest for one asset (all three LODs compiled in the worker; no QA). */
export function manifest(name: string, file: string): Promise<Manifest> {
  let m = manifests.get(name);
  if (!m) {
    m = ask({ manifest: name, file }) as Promise<Manifest>;
    manifests.set(name, m);
    m.catch(() => manifests.delete(name));
  }
  return m;
}

/** Painted sheets kept for a revisit: a few 2048² ones (48 MiB each), least recent out (D341). */
const sheets = new ByteCache<Sheet>(
  160 * 1024 * 1024,
  (s) => s.albedo.length + s.normal.length + s.orm.length,
);

/**
 * The painted trim sheet of `of`'s asset at `size` px: the rows it maps onto, its own project
 * materials among them (painted in the worker, once per asset and size while it stays cached; about
 * 50 ms a row at 2048²). Without `of`, all the built-ins.
 */
export const trimSheet = (size: SheetSize, of?: BuildRequest): Promise<Sheet> =>
  sheets.get(`${size}|${of ? `${targetKey(of.target)}@${of.lod}` : ''}`, () => {
    const known = of && looks.get(keyOf(of));
    return ask({
      sheet: true,
      size,
      ...(of ? { of } : {}),
      ...known,
    }) as Promise<Sheet>;
  });

/** Whether the view was built when the site was published: it is there as soon as it is fetched. */
export const isReady = (request: BuildRequest): Promise<boolean> => readyMade.has(request);

/** The ready-made view, else what the worker compiles. Recent results are cached per request: asking
 *  twice costs nothing. */
export function build(request: BuildRequest): Promise<BuildResult> {
  const key = keyOf(request);
  return builds.get(key, async () => {
    const left = new AbortController();
    running.set(key, () => left.abort());
    try {
      let made = await readyMade.get(request, left.signal);
      if (left.signal.aborted) throw new CancelledError();
      if (!made) {
        const { id, answer } = pool.ask({ request });
        running.set(key, () => pool.cancel(id));
        made = (await answer) as BuildResult;
      }
      looks.set(key, { materials: made.materials, regions: made.regions });
      return made;
    } finally {
      running.delete(key);
    }
  });
}

/** Stop a build still running (its promise rejects with `CancelledError`). */
export const cancelBuild = (request: BuildRequest): void => running.get(keyOf(request))?.();

/**
 * A recipe build request: the asset `name` of the entry module `file` (e.g. `dragon/dragon.ts`);
 * `neural` (its committed model outputs) makes it build the model tier.
 */
export const recipe = (name: string, lod: Lod, file: string, neural?: NeuralRef): BuildRequest => ({
  target: { kind: 'recipe', name, file, ...(neural ? { neural } : {}) },
  lod,
});
