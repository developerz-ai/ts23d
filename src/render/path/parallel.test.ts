// The worker script resolves in the source tree (worker.ts beside parallel.ts) and in the
// published dist/ (the bundled chunk sits at dist/, the worker at dist/render/path/worker.js).
// A failing worker fails the render with a coded error: it never hangs it, nor the next one.

import { describe, expect, it, spyOn } from 'bun:test';
import { compile, defineAsset } from '../../core/index.ts';
import type { PaintedSheet } from '../../material/index.ts';
import { box } from '../../primitives/index.ts';
import { cameraFor } from '../beauty.ts';
import { shareAll, sharedU8 } from '../shared.ts';
import { sheetTextures } from '../texture.ts';
import { newPrint } from './develop.ts';
import { newFilm } from './film.ts';
import { handedOff, IDLE_MOST, type RenderJob, renderThreads, workerUrl } from './parallel.ts';
import { makeSky } from './sky.ts';
import { worldData } from './world.ts';

const only =
  (...hrefs: string[]) =>
  async (u: URL): Promise<boolean> =>
    hrefs.includes(u.href);

describe('path-tracer worker script', () => {
  it('finds dist/render/path/worker.js from a bundled chunk at dist/', async () => {
    const chunk = 'file:///pkg/dist/chunk-abc123.js';
    const worker = 'file:///pkg/dist/render/path/worker.js';
    expect(await workerUrl(chunk, only(worker))).toBe(worker);
  });

  it('finds worker.js beside an unbundled dist/render/path/parallel.js, worker.ts in src', async () => {
    const js = 'file:///pkg/dist/render/path/worker.js';
    expect(await workerUrl('file:///pkg/dist/render/path/parallel.js', only(js))).toBe(js);
    const ts = new URL('./worker.ts', import.meta.url).href;
    expect(await workerUrl(import.meta.url)).toBe(ts);
  });

  it('answers undefined when no worker script ships (the caller traces in-line)', async () => {
    expect(await workerUrl('file:///pkg/dist/chunk-abc123.js', only())).toBeUndefined();
  });
});

const white: PaintedSheet = {
  size: 4,
  albedo: sharedU8(64).fill(255),
  normal: sharedU8(64).fill(128),
  orm: sharedU8(64).fill(255),
};
const cube = compile(
  defineAsset({
    name: 'crew_box',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [0.8, 0.6, 0.4] })),
  }),
);

function job(): RenderJob {
  const [width, height, spp] = [40, 24, 2];
  const cam = cameraFor(cube, { width, height });
  const sky = makeSky({ sun: [0, 0, 1], sunColor: [1, 1, 1] });
  const data = worldData(cube, cam, sheetTextures(white), { sky, floor: true });
  return {
    data: shareAll(data),
    cam,
    film: newFilm(width, height),
    print: newPrint(width, height, spp, true),
    spp,
    params: { maxDepth: 3, rrDepth: 2 },
    salt: 0,
  };
}

describe('renderThreads', () => {
  const pixels = async (threads: number): Promise<Buffer> =>
    Buffer.from((await renderThreads(threads, job)).print.rgba.slice());

  it('rejects when a worker fails, and when the job cannot be prepared; then renders again', async () => {
    // No camera: the main thread does not notice, every worker does at its first tile.
    const broken = { ...job(), cam: undefined } as unknown as RenderJob;
    await expect(renderThreads(2, () => broken)).rejects.toThrow(
      /T3D_RENDER_OPTIONS.*worker failed/,
    );
    const refuse = (): RenderJob => {
      throw new RangeError('no such asset');
    };
    await expect(renderThreads(2, refuse)).rejects.toThrow('no such asset');
    expect((await pixels(2)).equals(await pixels(1))).toBe(true);
  });

  it('never hires a worker that died while it waited for its first job', async () => {
    const Real = globalThis.Worker;
    const url = URL.createObjectURL(new Blob(['throw new Error("cannot load")']));
    const deaths: Promise<void>[] = [];
    // As when the script fails to load: as many members as may wait, more than any test here leaves.
    globalThis.Worker = class extends Real {
      constructor() {
        super(url);
        deaths.push(new Promise((died) => this.addEventListener('error', () => died())));
      }
    };
    try {
      const refuse = (): RenderJob => {
        throw new RangeError('no such asset');
      };
      await expect(renderThreads(IDLE_MOST, refuse)).rejects.toThrow('no such asset');
    } finally {
      globalThis.Worker = Real;
    }
    expect(deaths.length).toBeGreaterThan(0);
    await Promise.all(deaths);
    expect((await pixels(IDLE_MOST)).equals(await pixels(1))).toBe(true);
  });

  it('says when this thread is free: once its scene is built, before the picture is done', async () => {
    const log: string[] = [];
    const free = handedOff().then(() => log.push('free'));
    const render = renderThreads(2, () => {
      log.push('prepared');
      return job();
    }).then(() => log.push('done'));
    await Promise.all([free, render]);
    expect(log).toEqual(['prepared', 'free', 'done']);
  });

  it('gives the same bytes whatever the crew, more members than tiles included', async () => {
    const alone = await pixels(1);
    expect(alone.some((b) => b !== alone[0])).toBe(true);
    for (const n of [2, 5]) expect((await pixels(n)).equals(alone)).toBe(true);
  });

  it('keeps no more workers waiting than a usual render needs, and ends the rest', async () => {
    const ended = spyOn(globalThis.Worker.prototype, 'terminate');
    try {
      await pixels(IDLE_MOST + 4);
      expect(ended).toHaveBeenCalledTimes(4);
    } finally {
      ended.mockRestore();
    }
  });

  it('lets go of the workers it got when the system gives no more, with a coded error', async () => {
    const Real = globalThis.Worker;
    // Bun's workers say whether they keep the process alive.
    type Held = new (url: string | URL) => Worker & { ref(): void; unref(): void };
    const held = new Set<Worker>();
    let made = 0;
    globalThis.Worker = class extends (Real as unknown as Held) {
      constructor(url: string | URL) {
        if (++made > 1) throw new Error('no more threads');
        super(url);
      }
      override ref(): void {
        held.add(this);
        super.ref();
      }
      override unref(): void {
        held.delete(this);
        super.unref();
      }
      override terminate(): void {
        held.delete(this);
        super.terminate();
      }
    };
    try {
      await expect(renderThreads(IDLE_MOST + 2, job)).rejects.toThrow(
        /T3D_RENDER_OPTIONS.*no more threads/,
      );
    } finally {
      globalThis.Worker = Real;
    }
    expect(made).toBe(2);
    expect(held.size).toBe(0);
    expect((await pixels(2)).equals(await pixels(1))).toBe(true);
  });
});
