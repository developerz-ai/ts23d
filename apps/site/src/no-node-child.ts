// Runs the bundled compile worker with only what a browser's worker has: no Buffer, process, require
// or global. `node no-node-child.mjs <worker URL> <requests.json> <answers>` adds one JSON line per
// request to the file `answers`: a recipe may print what it likes. The files a page would fetch are
// read from disk. Bundled and started by ../browser-run.ts.

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import type { Answer, BuildRequest, BuildResult, WorkerIn, WorkerOut } from './compile-protocol.ts';

const [bundle = '', list = '', answers = ''] = process.argv.slice(2);
/** What to ask, and the path without an ending to keep the answer under. */
interface Wanted {
  readonly request: BuildRequest;
  readonly keep?: string;
}
const requests = JSON.parse(readFileSync(list, 'utf8')) as Wanted[];
const g = globalThis as unknown as Record<string, unknown>;
let hear: ((e: { data: WorkerIn }) => Promise<void>) | undefined;
let answer: WorkerOut | undefined;
/** Where the last error came from: the worker logs it, and posts only its message. */
let stack = '';
g['self'] = g;
g['addEventListener'] = (_: string, f: typeof hear) => {
  hear = f;
};
g['postMessage'] = (m: WorkerOut) => {
  answer = m;
};
/** What the worker reads of a reply. Not a Response: Node's own needs the Buffer that goes next. */
g['fetch'] = async (url: string) => {
  const bytes = new Uint8Array(readFileSync(url));
  const text = async (): Promise<string> => new TextDecoder().decode(bytes);
  return { ok: true, status: 200, text, arrayBuffer: async () => bytes.buffer };
};
console.error = (...said: unknown[]) => {
  const error = said.find((s) => s instanceof Error);
  if (error) stack = error.stack ?? '';
};
// A timer is a number there; Node's own object has methods. Its clear functions take the number.
const { setTimeout: later, setInterval: every } = globalThis;
g['setTimeout'] = (...a: Parameters<typeof later>) => Number(later(...a));
g['setInterval'] = (...a: Parameters<typeof every>) => Number(every(...a));
for (const name of ['Buffer', 'process', 'require', 'global', 'setImmediate', 'clearImmediate'])
  delete g[name];

/** What the worker says to `data`: its answer, or why there is none. */
async function ask(data: WorkerIn): Promise<{ readonly answer?: Answer; readonly error?: string }> {
  answer = undefined;
  stack = '';
  await hear?.({ data });
  // Read through a call: the compiler takes `answer` for what was assigned above.
  const said = ((): WorkerOut | undefined => answer)();
  if (said?.id !== data.id)
    return {
      error: said ? `it answered request ${said.id} instead` : 'the worker posted no answer',
    };
  return said.ok ? { answer: said.answer } : { error: stack || said.error };
}

/** The materials painted already. */
const painted = new Set<string>();

await import(bundle);
for (const [id, { request, keep }] of requests.entries()) {
  const { answer: built, error } = await ask({ id, request });
  let line: { readonly triangles?: number; readonly error?: string | undefined } = { error };
  if (built) {
    const { glb, ...about } = built as BuildResult;
    line = { triangles: about.triangles };
    if (keep) {
      writeFileSync(`${keep}.glb`, glb);
      writeFileSync(`${keep}.json`, JSON.stringify(about));
    }
    // The page paints its sheet next, and a material may fail only there.
    const { materials, regions } = about;
    if (keep === undefined && materials.some((m) => !painted.has(m))) {
      for (const m of materials) painted.add(m);
      const sheet = await ask({ id, sheet: true, size: 512, of: request, materials, regions });
      if (sheet.error) line = { error: `painting its texture sheet: ${sheet.error}` };
    }
  }
  appendFileSync(answers, `${JSON.stringify({ id, ...line })}\n`);
}
