// The disk side of the recipe neural cache: recipes/<name>/neural/<key>/{output-<i>.*, record.json}
// beside the recipe file (ADR 014). Loading re-checks every record and file hash (committed bytes
// are untrusted); saving puts a key's folder in place in one step. `provideRecipeNeural` is what a
// build calls before compiling.
// Local outputs (`local-<i>.*`, kept off git) are read only by `t3d neural run`, which sends them
// to the next request; a build never reads them, so it is the same build on every machine.

import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import {
  entryOf,
  NEURAL_CAP_BYTES,
  type NeuralEntry,
  type NeuralRecord,
  neuralCache,
  parseRecord,
  provideNeural,
  type RecipeNeuralCache,
  recordJson,
} from '../neural/index.ts';
import { failed, withCacheLock } from './neural-lock.ts';
import { draftName } from './scratch.ts';

const KEY = /^[0-9a-f]{64}$/;

/** `neural/.gitignore`, written with the first local output: no key's local files reach git. */
export const LOCAL_GITIGNORE =
  '# local neural outputs: kept on the machine that made them (ADR 014); record.json has the hash\n*/local-*\n';

/** `recipes/oak/oak.ts` → { recipe: 'oak', dir: 'recipes/oak/neural' }. */
export function neuralDirOf(recipeFile: string): { readonly recipe: string; readonly dir: string } {
  const abs = resolve(recipeFile);
  return { recipe: basename(abs).replace(/\.[cm]?[tj]s$/, ''), dir: join(dirname(abs), 'neural') };
}

/**
 * Every finished, valid entry under `dir` (missing dir = none). `local: false` leaves local
 * output files unread: their outputs are `absent`, as on a machine that never had them.
 */
export async function loadNeuralEntries(
  dir: string,
  o: { readonly local?: boolean } = {},
): Promise<NeuralEntry[]> {
  const out: NeuralEntry[] = [];
  for (const key of await keysIn(dir)) {
    const entry = await loadNeuralEntry(dir, key, o);
    if (entry) out.push(entry);
  }
  return out;
}

/** What `read` finds at `path`; undefined where nothing is. Anything else that goes wrong is not
 *  "nothing": an output that is there would be bought again, or removed as unfinished. */
const there = <T>(path: string, read: Promise<T>): Promise<T | undefined> =>
  read.catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return undefined;
    throw failed(`${path} cannot be read: ${e.message}`, 'make it readable, then run again');
  });

const keysIn = async (dir: string): Promise<string[]> =>
  ((await there(dir, readdir(dir))) ?? []).filter((k) => KEY.test(k)).sort();

const recordOf = async (dir: string, key: string): Promise<NeuralRecord | undefined> => {
  const file = join(dir, key, 'record.json');
  const text = await there(file, readFile(file, 'utf8'));
  return text === undefined ? undefined : parseRecord(text, file);
};

/** One entry, checked; undefined when there is none, or an unfinished one. */
export async function loadNeuralEntry(
  dir: string,
  key: string,
  o: { readonly local?: boolean } = {},
): Promise<NeuralEntry | undefined> {
  const record = await recordOf(dir, key);
  if (!record) return undefined;
  const files = new Map<string, Uint8Array>();
  for (const out of record.outputs) {
    if (out.local && o.local === false) continue;
    const file = join(dir, key, out.file);
    const bytes = await there(file, readFile(file));
    if (bytes) files.set(out.file, new Uint8Array(bytes));
  }
  return entryOf(record, files);
}

/** Bytes of every committed output under `dir`, by the files' own sizes (local ones do not count). */
export async function committedBytes(dir: string): Promise<number> {
  let bytes = 0;
  for (const key of await keysIn(dir))
    for (const out of (await recordOf(dir, key))?.outputs ?? [])
      if (!out.local) {
        const file = join(dir, key, out.file);
        bytes += (await there(file, stat(file)))?.size ?? 0;
      }
  return bytes;
}

/**
 * Put an entry's folder in place, returning its path. It is written beside it and renamed: a reader
 * and `t3d build --watch` see all of it or nothing. A finished entry stays, the first one wins. The
 * look at what is there, the cap, the removal of an unfinished folder and the rename are one step
 * for every writer of `dir`.
 */
export const saveNeuralEntry = (dir: string, e: NeuralEntry): Promise<string> =>
  withCacheLock(dir, async () => {
    const { key, outputs } = e.record;
    const at = join(dir, key);
    if (await recordOf(dir, key)) return at;
    const more = outputs.reduce((n, o) => n + (o.local ? 0 : o.bytes), 0);
    const after = (await committedBytes(dir)) + more;
    if (more > 0 && after > NEURAL_CAP_BYTES)
      throw failed(
        `${basename(dirname(resolve(dir)))}: neural cache would hold ${after} bytes, cap ${NEURAL_CAP_BYTES} (ADR 014)`,
        "ask for smaller outputs (size, width/height, maxTriangles), delete unused keys under neural/, or keep an output that only feeds a next request off git: ctx.neural(task, request, { keep: 'local' }); then run again",
      );
    const draft = join(dir, draftName(key.slice(0, 12)));
    try {
      await mkdir(draft, { recursive: true });
      if (outputs.some((o) => o.local)) await ignoreLocal(dir);
      for (const [i, o] of outputs.entries())
        await writeFile(join(draft, o.file), e.outputs[i]?.bytes ?? new Uint8Array());
      await writeFile(join(draft, 'record.json'), recordJson(e.record));
      await rm(at, { recursive: true, force: true }); // without a record it was never finished
      await rename(draft, at);
    } catch (e) {
      await rm(draft, { recursive: true, force: true }).catch(() => {}); // `e` says what went wrong
      throw e;
    }
    return at;
  });

/** `neural/.gitignore` ignores `local-*`; rules a user already wrote there are kept. */
async function ignoreLocal(dir: string): Promise<void> {
  const file = join(dir, '.gitignore');
  const had = await readFile(file, 'utf8').catch(() => '');
  if (had.split('\n').some((l) => l.trim() === '*/local-*')) return;
  await writeFile(
    file,
    had === '' ? LOCAL_GITIGNORE : `${had.replace(/\n*$/, '\n')}${LOCAL_GITIGNORE}`,
  );
}

const INSTALLED = '/node_modules/@developerz.ai/ts23d/';

/**
 * The fix of a miss for a recipe inside an installed package with no `neural/` folder: the npm
 * package ships recipes without their model outputs, so "run it, then commit" is the wrong advice.
 */
async function installedFix(recipe: string, dir: string): Promise<string | undefined> {
  if (!dir.replaceAll('\\', '/').includes(INSTALLED)) return undefined;
  if (await stat(dir).catch(() => undefined)) return undefined;
  return `the npm package does not ship model outputs (they stay in git): clone https://github.com/developerz-ai/ts23d and build recipes/${recipe}/${recipe}.ts there, or copy the recipe folder into your project and run \`t3d neural run <copy>/${recipe}.ts\` on a machine with the adapters its README names`;
}

/** Load the recipe's committed cache and provide it to compiles of `assets` (offline). */
export async function provideRecipeNeural(
  recipeFile: string,
  assets: readonly string[],
  requireNeural: boolean,
): Promise<RecipeNeuralCache> {
  const { recipe, dir } = neuralDirOf(recipeFile);
  const missingFix = await installedFix(recipe, dir);
  const cache = neuralCache({
    recipe,
    offline: true,
    requireNeural,
    ...(missingFix ? { missingFix } : {}),
    entries: await loadNeuralEntries(dir, { local: false }),
  });
  provideNeural(cache, assets);
  return cache;
}
