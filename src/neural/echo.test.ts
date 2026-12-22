// A server that repeats the caller's credential wherever it can: in every string and field name of
// every reply, in every header, with every kind of status, one place at a time. Through every
// adapter that talks to a service (echo-fake.ts), nothing that is printed, thrown, listed, recorded
// or stored may hold it. A new field needs no new case: the places are found in the replies.

import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { FLOWS, type Flow, KEY, type Reply } from './echo-fake.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { memoryPending } from './pending-store.ts';
import { neuralCache } from './recipe-cache.ts';
import type { WireFetch } from './wire.ts';

/** Every way one JSON value can repeat the key: each string, and each object a field named so. */
function* echoes(v: unknown): Generator<unknown> {
  if (typeof v === 'string') {
    yield KEY;
    yield `${v}-${KEY}`;
    yield `${v} ${KEY.toLowerCase()}`;
  } else if (Array.isArray(v)) {
    for (const [i, x] of v.entries()) for (const e of echoes(x)) yield v.with(i, e);
  } else if (typeof v === 'object' && v !== null) {
    yield { ...v, [KEY]: KEY };
    for (const [k, x] of Object.entries(v)) {
      yield { ...v, [k]: KEY };
      for (const e of echoes(x)) yield { ...v, [k]: e };
    }
  }
}
const said = { error: `bad key ${KEY}`, message: `bad key ${KEY}`, detail: `bad key ${KEY}` };
const STATUSES = [0, 200, 303, 307, 400, 401, 402, 403, 404, 408, 409, 422, 429, 500, 502];
/** A file with the key in its metadata. */
const branded = writeMeshGlb([{ name: KEY, mesh: cube() }]);

function* variants(r: Reply): Generator<Reply> {
  const all = { 'content-type': `text/${KEY}`, location: `https://${KEY}.test/${KEY}` };
  yield { ...r, headers: { ...all, 'retry-after': KEY, 'content-length': KEY } };
  yield { body: KEY };
  for (const status of STATUSES) yield { status, body: said, headers: all };
  for (const status of [200, 400, 500]) yield { status, body: said };
  if (r.body instanceof Uint8Array) yield { body: branded };
  else for (const body of echoes(r.body)) yield { ...(r.status ? { status: r.status } : {}), body };
}

let printed: string[] = [];
let spies: { mockRestore(): void }[] = [];
beforeEach(() => {
  printed = [];
  const note = (...a: unknown[]): void => void printed.push(a.map(String).join(' '));
  spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) =>
    spyOn(console, k).mockImplementation(note),
  );
});
afterEach(() => {
  for (const s of spies) s.mockRestore();
});

/** Runs the flow with the `n`th request answered by `other`; returns all that came out of it. */
async function out(f: Flow, n: number, other?: Reply): Promise<{ text: string; asked: string[] }> {
  const asked: string[] = [];
  const used = new Map<string, number>();
  const fetch: WireFetch = async (url, init) => {
    const at = `${init.method} ${new URL(url).pathname}`;
    const k = used.get(at) ?? 0;
    used.set(at, k + 1);
    asked.push(at);
    const list = f.routes[at] ?? [];
    const real = list[Math.min(k, list.length - 1)] ?? { status: 404, body: {} };
    const r = asked.length - 1 === n && other ? other : real;
    const file = r.body instanceof Uint8Array ? r.body : undefined;
    const bytes = file ?? new TextEncoder().encode(JSON.stringify(r.body));
    const type = file
      ? at.endsWith('.glb')
        ? 'model/gltf-binary'
        : 'image/png'
      : 'application/json';
    const h = new Map(Object.entries({ 'content-type': type, ...r.headers }));
    const status = r.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (name) => h.get(name.toLowerCase()) ?? null },
      arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
    };
  };
  const text: string[] = [];
  const pending = memoryPending();
  try {
    const a = f.make({ fetch, pending, onWait: (m) => text.push(m) });
    const { entry } = await neuralCache({ recipe: 'r' }).fill(a, f.job);
    text.push(JSON.stringify(entry.record), JSON.stringify(await a.models()));
    for (const o of entry.outputs) text.push(new TextDecoder('latin1').decode(o.bytes));
  } catch (e) {
    text.push(
      String(e),
      JSON.stringify(e),
      (e as Error).stack ?? '',
      (e as { fix: string }).fix,
      Bun.inspect(e),
    );
  }
  return { text: [...text, ...[...pending.map].flat(), ...printed.splice(0)].join('\n'), asked };
}

describe('a server that repeats the credential anywhere in any reply', () => {
  for (const f of FLOWS)
    test(`${f.name}: it is in nothing that comes out`, async () => {
      const { asked } = await out(f, -1);
      expect([...new Set(asked)].sort()).toEqual(Object.keys(f.routes).sort());
      const leaks: string[] = [];
      let tried = 0;
      for (const [n, at] of asked.entries()) {
        const list = f.routes[at] ?? [];
        const nth = asked.slice(0, n).filter((x) => x === at).length;
        const real = list[Math.min(nth, list.length - 1)] ?? { body: {} };
        for (const v of variants(real)) {
          tried++;
          const { text } = await out(f, n, v);
          if (text.toLowerCase().match(/(sk|mar)-fake-key/))
            leaks.push(`${at} answered ${JSON.stringify(v).slice(0, 200)} → ${text.slice(0, 300)}`);
        }
      }
      expect(leaks.slice(0, 5)).toEqual([]);
      expect(tried).toBeGreaterThan(20);
    }, 60_000);
});
