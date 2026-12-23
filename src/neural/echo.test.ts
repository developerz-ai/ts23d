// A server that repeats the caller's credential wherever it can: in every string and field name of
// every reply, in every header, with every kind of status, one place at a time. Through every
// adapter that talks to a service (echo-fake.ts), nothing that is printed, thrown, listed, recorded
// or stored may hold it. A new field needs no new case: the places are found in the replies. Each flow
// has keys of its own: which credentials are known is shared by the whole process, so one adapter
// that forgot to register its key would hide behind another that did.

import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { encodePng } from '../core/index.ts';
import { type Flow, flowsWith, type Reply } from './echo-fake.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { memoryPending } from './pending-store.ts';
import { neuralCache } from './recipe-cache.ts';
import type { WireFetch } from './wire.ts';

/** Every way one JSON value can repeat the key: each string, and each object a field named so. */
function* echoes(v: unknown, key: string): Generator<unknown> {
  if (typeof v === 'string') {
    yield key;
    yield `${v} ${key.toLowerCase()}`;
    if (key.length > 7) yield `${v}-${key}`; // a short one may be a part of any name
  } else if (Array.isArray(v)) {
    for (const [i, x] of v.entries()) for (const e of echoes(x, key)) yield v.with(i, e);
  } else if (typeof v === 'object' && v !== null) {
    yield { ...v, [key]: key };
    for (const [k, x] of Object.entries(v)) {
      yield { ...v, [k]: key };
      for (const e of echoes(x, key)) yield { ...v, [k]: e };
    }
  }
}
const STATUSES = [0, 200, 303, 307, 400, 401, 402, 403, 404, 408, 409, 422, 429, 500, 502];

/** A file of the kind asked for, valid but for the key in its metadata. */
function branded(file: Uint8Array, key: string): Uint8Array {
  if (file[0] !== 0x89) return writeMeshGlb([{ name: key, mesh: cube() }]);
  const end = file.length - 12; // the IEND chunk
  const chunk = new TextEncoder().encode(`tEXtComment\0${key}`);
  const text = new Uint8Array(chunk.length + 8);
  const view = new DataView(text.buffer);
  view.setUint32(0, chunk.length - 4);
  text.set(chunk, 4);
  view.setUint32(chunk.length + 4, Bun.hash.crc32(chunk));
  return new Uint8Array([...file.subarray(0, end), ...text, ...file.subarray(end)]);
}

function* variants(r: Reply, key: string): Generator<Reply> {
  const said = { error: `bad key ${key}`, message: `bad key ${key}`, detail: `bad key ${key}` };
  const all = { 'content-type': `text/${key}`, location: `https://${key}.test/${key}` };
  yield { ...r, headers: { ...all, 'retry-after': key, 'content-length': key } };
  yield { body: key };
  for (const status of STATUSES) yield { status, body: said, headers: all };
  for (const status of [200, 400, 500]) yield { status, body: said };
  if (r.body instanceof Uint8Array) {
    if (key.length > 7) yield { body: branded(r.body, key) };
  } else
    for (const body of echoes(r.body, key))
      yield { ...(r.status ? { status: r.status } : {}), body };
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
async function out(
  f: Flow,
  n: number,
  other?: Reply,
): Promise<{ text: string; asked: string[]; ended: string }> {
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
  let ended = 'kept';
  // Long for the job as it should go, short where a reply sends it waiting.
  const ms = other ? 60 : 20_000;
  try {
    const a = f.make({
      fetch,
      pending,
      timeoutMs: ms,
      jobTimeoutMs: ms,
      onWait: (m) => text.push(m),
    });
    const { entry } = await neuralCache({ recipe: 'r' }).fill(a, f.job);
    text.push(JSON.stringify(entry.record), JSON.stringify(await a.models()));
    for (const o of entry.outputs) text.push(new TextDecoder('latin1').decode(o.bytes));
  } catch (e) {
    ended = String(e);
    text.push(
      String(e),
      JSON.stringify(e),
      (e as Error).stack ?? '',
      (e as { fix: string }).fix,
      Bun.inspect(e),
    );
  }
  return {
    text: [...text, ...[...pending.map].flat(), ...printed.splice(0)].join('\n'),
    asked,
    ended,
  };
}

test('the marked image is a valid one: it is refused for its text, not for its form', async () => {
  const [f] = flowsWith('Sk-Fake-png-9x', 'unused');
  const png = branded(encodePng(4, 4, new Uint8Array(64).fill(120)), 'Another-text');
  const outputs = [{ mime: 'image/png', data: Buffer.from(png).toString('base64') }];
  const got = await out(f as Flow, 2, { body: { status: 'done', outputs } });
  expect([got.ended, got.text.includes('Another-text')]).toEqual(['kept', true]);
});

for (const kind of ['long', 'short'] as const)
  describe(`a server that repeats a ${kind} credential anywhere in any reply`, () => {
    for (let i = 0; i < flowsWith('', '').length; i++) {
      const id = String.fromCharCode(97 + i);
      const [key, router] =
        kind === 'long' ? [`Sk-Fake-${id}-9x`, `Mar-Fake-${id}-7y`] : [`Q${id}9`, `Z${id}7`];
      const f = flowsWith(key, router)[i] as Flow;
      test(`${f.name}: it is in nothing that comes out`, async () => {
        const { asked, ended } = await out(f, -1);
        expect([...new Set(asked)].sort()).toEqual(Object.keys(f.routes).sort());
        expect(ended).toContain(f.ends ?? 'kept');
        const leaks: string[] = [];
        let tried = 0;
        for (const [n, at] of asked.entries()) {
          const list = f.routes[at] ?? [];
          const nth = asked.slice(0, n).filter((x) => x === at).length;
          const real = list[Math.min(nth, list.length - 1)] ?? { body: {} };
          for (const k of f.keys)
            for (const v of variants(real, k)) {
              tried++;
              const text = (await out(f, n, v)).text.toLowerCase();
              if (f.keys.some((x) => text.includes(x.toLowerCase())))
                leaks.push(
                  `${at} answered ${JSON.stringify(v).slice(0, 200)} → ${text.slice(0, 300)}`,
                );
            }
        }
        expect(leaks.slice(0, 5)).toEqual([]);
        expect(tried).toBeGreaterThan(20);
      }, 120_000);
    }
  });
