// Per-asset facts (`media/<name>/facts.json`: measures, sources, critique, liveries, sounds, clips,
// images), fetched once per asset. Null for an asset with no committed outputs; a failed fetch
// rejects, and the next ask tries again.

import type { Item } from './item.ts';
import type { MediaFacts } from './media-types.ts';

const cache = new Map<string, Promise<MediaFacts>>();

async function fetched(url: string): Promise<MediaFacts> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} could not be fetched (HTTP ${res.status})`);
  return (await res.json()) as MediaFacts;
}

export function loadFacts(item: Item): Promise<MediaFacts | null> {
  const url = item.media?.facts;
  if (!url) return Promise.resolve(null);
  let hit = cache.get(url);
  if (!hit) {
    hit = fetched(url);
    cache.set(url, hit);
    hit.catch(() => cache.delete(url));
  }
  return hit;
}
