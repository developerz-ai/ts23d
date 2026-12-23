// Views that were built when the site was published. A sculpted asset takes 5 to 20 s to compile in a
// browser, and what comes out is the same to the last byte wherever it is compiled. So the publish job
// runs this page's own worker once for every slow view that a page opens on (../ready-views.ts), and the
// page fetches the file. Another LOD or tier is compiled here, and so is this one when no file arrives.

import type { BuildRequest, BuildResult } from './compile-protocol.ts';

/** Where they lie under the site's root: `<name>.<hash>.glb.gz`, `<name>.<hash>.json` (the rest of the
 *  result) and `index.json`, the hash of each name. It is a hash of the content: what a browser kept
 *  from before a deploy is never taken for what is there now. */
export const READY = 'ready';

/** The name a view is published under; null for what never is: a diorama, a build with options. */
export function readyName({ target, lod, keepParts, animations }: BuildRequest): string | null {
  if (target.kind !== 'recipe' || keepParts || animations === false) return null;
  return `${target.name}${target.neural ? '.models' : ''}.${lod}`;
}

/** How long nothing at all may arrive, ms: then the page compiles the view itself. */
const PATIENCE = { list: 3000, file: 8000 };

/** The host sends the file as it lies there: half to a quarter of the GLB's size. */
const unpacked = (b: Blob): Promise<ArrayBuffer> =>
  new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

/** `work`, or a failure as soon as `signal` aborts: unpacking and a request that hangs do not stop. */
function unless<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((done, fail) => {
    const stop = (): void => fail(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(done, fail).finally(() => signal.removeEventListener('abort', stop));
  });
}

export class ReadyMade {
  private hashes: Promise<ReadonlyMap<string, string>> | null = null;

  constructor(
    /** The site's root path, ending in `/`. */
    private readonly base: string,
    private readonly ask: (url: string, o: RequestInit) => Promise<Response> = (url, o) =>
      fetch(url, o),
    private readonly patience = PATIENCE,
  ) {}

  /** What was published: nothing under the dev server, or when the list does not arrive. */
  private listed(): Promise<ReadonlyMap<string, string>> {
    this.hashes ??= this.file('index.json', this.patience.list, { cache: 'no-cache' })
      .then(
        async (b) => new Map(Object.entries(JSON.parse(await b.text()) as Record<string, string>)),
      )
      .catch(() => new Map<string, string>());
    return this.hashes;
  }

  /** A file, however slowly it comes; a failure when nothing more of it does. */
  private async file(name: string, patience: number, o: RequestInit = {}): Promise<Blob> {
    const url = `${this.base}${READY}/${name}`;
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(new Error(`${url} stopped arriving`)), patience);
    };
    const read = async (): Promise<Blob> => {
      const r = await this.ask(url, { ...o, signal: stop.signal });
      if (!r.ok || !r.body) throw new Error(`${url} could not be fetched (HTTP ${r.status})`);
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      const body = r.body.getReader();
      for (let c = await body.read(); !c.done; c = await body.read()) {
        wait();
        chunks.push(c.value);
      }
      return new Blob(chunks);
    };
    const leave = (): void => stop.abort(o.signal?.reason);
    o.signal?.addEventListener('abort', leave);
    wait();
    try {
      return await unless(stop.signal, read());
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', leave);
    }
  }

  /** Its name and hash; undefined for what was not published. */
  private async published(request: BuildRequest): Promise<string | undefined> {
    if (typeof DecompressionStream === 'undefined') return undefined; // Safari before 16.4
    const name = readyName(request);
    const hash = name === null ? undefined : (await this.listed()).get(name);
    return hash && `${name}.${hash}`;
  }

  async has(request: BuildRequest): Promise<boolean> {
    return (await this.published(request)) !== undefined;
  }

  /** The published result, or null: then it is for the worker to compile, unless `signal` aborted. */
  async get(request: BuildRequest, signal: AbortSignal): Promise<BuildResult | null> {
    const name = await this.published(request);
    if (!name || signal.aborted) return null;
    const { file } = this.patience;
    // Ends what still runs when the visitor leaves, and when one of the two files fails.
    const both = new AbortController();
    const leave = (): void => both.abort(signal.reason);
    signal.addEventListener('abort', leave);
    try {
      const [about, glb] = await unless(
        both.signal,
        Promise.all([
          this.file(`${name}.json`, file, { signal: both.signal }).then((b) => b.text()),
          this.file(`${name}.glb.gz`, file, { signal: both.signal }).then(unpacked),
        ]),
      );
      const rest = JSON.parse(about) as Omit<BuildResult, 'glb'>;
      return { ...rest, glb: new Uint8Array(glb), ahead: true };
    } catch (error) {
      if (!signal.aborted) console.warn(`ts23d: ${name} did not arrive; compiling it here`, error);
      both.abort(error);
      return null;
    } finally {
      signal.removeEventListener('abort', leave);
    }
  }
}
