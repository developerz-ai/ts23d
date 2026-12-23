// Worker side of the model tier: before a model-tier compile, fetch the recipe's committed model
// outputs (published by the media plugin under `media/neural/<folder>/<key>/`), re-check every
// record and hash with the library (committed bytes are untrusted), and keep them as the
// recipe's neural cache, so `ctx.neural` hits exactly as in `t3d build`. Local outputs (ADR 014:
// raw files kept on the machine that made them) are never fetched: the record's sha256 carries the
// chain, as on a fresh clone. A fetch or hash failure rejects: the model tier never silently shows
// the CPU asset under a "model tier" label. `setTier` says before each compile whether it gets
// them: the CPU tier of a recipe that holds both tiers compiles with every ask a miss.

import {
  entryOf,
  neuralCache,
  parseRecord,
  provideNeural,
  provideNeuralSource,
} from '@developerz.ai/ts23d';
import { again } from './again.ts';
import type { NeuralRef } from './compile-protocol.ts';

const fetches = new Map<string, Promise<void>>();
/** What was fetched, by asset. */
const caches = new Map<string, ReturnType<typeof neuralCache>>();

/** What `read` makes of the answer to `url`. (Read inside the retry: a connection can drop half way
 * through a file of megabytes, long after its headers came.) */
async function fetched<T>(url: string, read: (res: Response) => Promise<T>): Promise<T> {
  const got = await again(async () => {
    const res = await fetch(url);
    return res.ok ? { body: await read(res) } : { status: res.status };
  });
  if ('status' in got)
    throw new Error(`model output ${url} could not be fetched (HTTP ${got.status})`);
  return got.body;
}

async function load(asset: string, ref: NeuralRef): Promise<void> {
  const entries = await Promise.all(
    ref.dirs.map(async (dir) => {
      const where = `${dir}record.json`;
      const record = parseRecord(await fetched(where, (r) => r.text()), where);
      const files = new Map<string, Uint8Array>();
      for (const o of record.outputs.filter((x) => !x.local))
        files.set(o.file, new Uint8Array(await fetched(`${dir}${o.file}`, (r) => r.arrayBuffer())));
      return entryOf(record, files);
    }),
  );
  caches.set(asset, neuralCache({ recipe: ref.recipe, entries, offline: true }));
}

/** Fetch `asset`'s committed model outputs once (a failed load is retried next time). */
export function fetchFor(asset: string, ref: NeuralRef): Promise<void> {
  let hit = fetches.get(asset);
  if (!hit) {
    hit = load(asset, ref);
    fetches.set(asset, hit);
    hit.catch(() => fetches.delete(asset));
  }
  return hit;
}

/**
 * Give `asset` the model outputs that were fetched for it, or none: every ask misses. Called right
 * before a compile, which nothing can interrupt. (Set while outputs were on their way, the CPU tier of
 * a visitor who switched meanwhile was compiled with them.)
 */
export function setTier(asset: string, models: boolean): void {
  const cache = caches.get(asset);
  if (!cache) return;
  if (models) provideNeural(cache, [asset]);
  else provideNeuralSource([asset], { get: () => null });
}
