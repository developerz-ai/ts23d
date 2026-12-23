// A view built when the site was published. Failure first: whatever is wrong with the file, or with the
// list, the page still gets its model, compiled by the worker.

import { afterAll, describe, expect, spyOn, test } from 'bun:test';
import type { BuildRequest, Lod } from './compile-protocol.ts';
import { ReadyMade, readyName } from './ready-made.ts';

// The page says in the console what did not arrive.
const said = spyOn(console, 'warn').mockImplementation(() => {});
afterAll(() => said.mockRestore());

const view = (name: string, lod: Lod = 0, neural = false): BuildRequest => ({
  target: {
    kind: 'recipe',
    name,
    file: `${name}/${name}.ts`,
    ...(neural ? { neural: { recipe: name, dirs: [] } } : {}),
  },
  lod,
});
const ABOUT = {
  triangles: 12,
  budget: 20,
  ms: 9000,
  parts: [],
  materials: ['hide'],
  regions: [42],
};
const never = new AbortController().signal;

/** A site that has `files`, and the addresses it was asked for. */
function site(
  files: Readonly<Record<string, () => Response | Promise<Response>>>,
  patience?: { readonly list: number; readonly file: number },
) {
  const asked: string[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  const ask = async (url: string, o: RequestInit): Promise<Response> => {
    asked.push(url);
    signals.push(o.signal);
    return (
      (await files[url.slice('/ts23d/ready/'.length)]?.()) ?? new Response('', { status: 404 })
    );
  };
  return { ready: new ReadyMade('/ts23d/', ask, patience), asked, signals };
}
const dragon = {
  'index.json': () => Response.json({ 'dragon.models.0': 'abc' }),
  'dragon.models.0.abc.json': () => Response.json(ABOUT),
  'dragon.models.0.abc.glb.gz': () => new Response(Bun.gzipSync(new Uint8Array([1, 2, 3]))),
};

describe('a ready-made view', () => {
  test('is null, for the worker to compile, when the list or the file is missing or no answer', async () => {
    const html = (): Response => new Response('<!doctype html>'); // a dev server's answer to anything
    const dropped = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
    for (const files of [
      {},
      { 'index.json': html },
      { 'index.json': dropped },
      { 'index.json': () => Response.json(null) },
      { ...dragon, 'dragon.models.0.abc.glb.gz': dropped },
      { ...dragon, 'dragon.models.0.abc.glb.gz': html },
      { ...dragon, 'dragon.models.0.abc.json': html },
      { 'index.json': dragon['index.json'] },
    ])
      expect(await site(files).ready.get(view('dragon', 0, true), never)).toBeNull();
  });

  test('is given up when nothing more of it arrives, and never because the line is slow', async () => {
    const patience = { list: 30, file: 30 };
    const hangs = (): Promise<Response> => new Promise(() => {});
    const packed = Bun.gzipSync(new Uint8Array([1, 2, 3]));
    const stream = (start: (c: ReadableStreamDefaultController<Uint8Array>) => void) => () =>
      new Response(new ReadableStream<Uint8Array>({ start }));
    const stops = stream((c) => c.enqueue(packed.slice(0, 3)));
    const crawls = stream((c) => {
      const next = (i: number): void => {
        c.enqueue(packed.slice(i, i + 1));
        if (i + 1 < packed.length) setTimeout(next, 5, i + 1);
        else c.close();
      };
      next(0);
    });
    const glb = 'dragon.models.0.abc.glb.gz';
    for (const files of [
      { 'index.json': hangs },
      { ...dragon, 'dragon.models.0.abc.json': hangs },
      { ...dragon, [glb]: hangs },
      { ...dragon, [glb]: stops },
    ])
      expect(await site(files, patience).ready.get(view('dragon', 0, true), never)).toBeNull();
    const t0 = performance.now();
    const slow = await site({ ...dragon, [glb]: crawls }, patience).ready.get(
      view('dragon', 0, true),
      never,
    );
    expect(slow?.glb).toEqual(new Uint8Array([1, 2, 3]));
    expect(performance.now() - t0).toBeGreaterThan(patience.file * 2);
  });

  test('ends the moment its visitor leaves, also when what it does cannot be stopped', async () => {
    const left = new AbortController();
    const hangs = (): Promise<Response> => new Promise(() => {});
    const { ready, asked, signals } = site({ ...dragon, 'dragon.models.0.abc.glb.gz': hangs });
    const got = ready.get(view('dragon', 0, true), left.signal);
    await Bun.sleep(5);
    left.abort();
    expect(await Promise.race([got, Bun.sleep(500).then(() => 'still busy')])).toBeNull();
    // The request that was still running ends too, and that is no news.
    expect(asked.at(-1)).toContain('.glb.gz');
    expect(signals.at(-1)?.aborted).toBe(true);
    expect(said.mock.calls.join()).not.toContain('AbortError');
  });

  test('leaves nothing running: not after one file failed, nor for a visitor who left before the list came', async () => {
    const hangs = (): Promise<Response> => new Promise(() => {});
    const half = site({
      ...dragon,
      'dragon.models.0.abc.json': () => new Response('', { status: 500 }),
      'dragon.models.0.abc.glb.gz': hangs,
    });
    expect(await half.ready.get(view('dragon', 0, true), never)).toBeNull();
    expect(half.asked.at(-1)).toContain('.glb.gz');
    expect(half.signals.at(-1)?.aborted).toBe(true);

    const left = new AbortController();
    const early = site(dragon);
    const got = early.ready.get(view('dragon', 0, true), left.signal);
    left.abort();
    expect(await got).toBeNull();
    expect(early.asked).toEqual(['/ts23d/ready/index.json']);
  });

  test('is never asked for by a browser that could not unpack it', async () => {
    const { ready, asked } = site(dragon);
    const native = globalThis.DecompressionStream;
    try {
      Reflect.deleteProperty(globalThis, 'DecompressionStream');
      expect(await ready.has(view('dragon', 0, true))).toBe(false);
    } finally {
      globalThis.DecompressionStream = native;
    }
    expect(asked).toEqual([]);
  });

  test('is what the worker answers, and says that it was built ahead', async () => {
    const { ready } = site(dragon);
    expect(await ready.get(view('dragon', 0, true), never)).toEqual({
      ...ABOUT,
      glb: new Uint8Array([1, 2, 3]),
      ahead: true,
    });
  });

  test('is only asked for where there is one, and the list once', async () => {
    const { ready, asked } = site(dragon);
    // The CPU tier of the same asset, another LOD, and builds with options are others.
    const others = [view('dragon'), view('dragon', 1, true), view('oak')];
    for (const v of others) expect(await ready.get(v, never)).toBeNull();
    for (const o of [{ keepParts: true }, { animations: false }])
      expect(await ready.has({ ...view('dragon', 0, true), ...o })).toBe(false);
    expect(asked).toEqual(['/ts23d/ready/index.json']);
  });

  test('has a name of its own for each tier and LOD, and a diorama none', () => {
    const names = [view('a'), view('a', 1), view('a', 0, true)].map(readyName);
    expect(names).toEqual(['a.0', 'a.1', 'a.models.0']);
    expect(
      readyName({ target: { kind: 'diorama', name: 'a', footprint: {} as never }, lod: 0 }),
    ).toBeNull();
  });
});
