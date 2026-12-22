// Runs the bundled compile worker where Bun shows it only what a browser has: no Buffer, no process.
// `bun no-node-child.ts <worker bundle> <requests.json>` prints one JSON line per answer. The files a
// page would fetch are read from disk. Used by browser-compile.test.ts.

import { readFileSync, writeSync } from 'node:fs';
import type { BuildRequest, WorkerIn, WorkerOut } from './compile-protocol.ts';

const [bundle = '', list = ''] = process.argv.slice(2);
const requests = JSON.parse(readFileSync(list, 'utf8')) as BuildRequest[];
const g = globalThis as unknown as Record<string, unknown>;
let hear: ((e: { data: WorkerIn }) => Promise<void>) | undefined;
let answer: WorkerOut | undefined;
g['self'] = g;
g['addEventListener'] = (_: string, f: typeof hear) => {
  hear = f;
};
g['postMessage'] = (m: WorkerOut) => {
  answer = m;
};
g['fetch'] = async (url: string) => new Response(readFileSync(url));
for (const name of ['Buffer', 'process', 'require', 'global']) delete g[name];

await import(bundle);
for (const [id, request] of requests.entries()) {
  await hear?.({ data: { id, request } });
  const said = answer?.ok
    ? { ok: true, triangles: (answer.answer as { triangles: number }).triangles }
    : { ok: false, error: answer?.error ?? 'no answer' };
  writeSync(1, `${JSON.stringify({ ...said, target: request.target, lod: request.lod })}\n`);
}
