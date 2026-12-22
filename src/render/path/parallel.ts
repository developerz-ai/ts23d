// A render on worker threads: the world's arrays, its tree, the film and the picture live in shared
// memory, and a crew of workers claims the film's tiles until none are left, then develops it
// together (steps.ts). Every pixel owns its seed and its film slot, so the result is byte-identical
// to one thread's whatever the crew's size or claim order. Workers wait for the next render when
// they are done: a fresh one spends its first second loading and compiling the tracer. Without a
// global Worker (Node), or when no worker script can be found next to this code, runs in-line
// (same bytes, one core).

import { Ts23dError } from '../../core/index.ts';
import type { PerspectiveCamera } from '../camera.ts';
import { developSteps, type Print } from './develop.ts';
import { type Film, renderTile, tileCount } from './film.ts';
import type { TraceParams } from './integrator.ts';
import { runAlone, type Step, stepCounters } from './steps.ts';
import { assemble, type WorldData } from './world.ts';

/** One render: what to trace, how, and where the film and the picture go. */
export interface RenderJob {
  readonly data: WorldData;
  readonly cam: PerspectiveCamera;
  readonly film: Film;
  readonly print: Print;
  readonly spp: number;
  readonly params: TraceParams;
  readonly salt: number;
}

/** What each worker of a crew receives. */
export interface CrewJob {
  readonly job: RenderJob;
  readonly crew: number;
  readonly counters: Int32Array;
}

/** A render as steps: trace the film tile by tile, then develop it. */
export function stepsOf(j: RenderJob): Step[] {
  const w = assemble(j.data);
  const trace = (from: number, to: number): void => {
    for (let t = from; t < to; t++) renderTile(w, j.cam, j.film, t, j.spp, j.params, j.salt);
  };
  return [{ items: tileCount(j.film), band: 1, run: trace }, ...developSteps(j.film, j.print)];
}

/** Where the worker script lives relative to this code: source tree, unbundled dist, bundled chunk. */
const WORKER_PATHS = ['./worker.ts', './worker.js', './render/path/worker.js'] as const;

const fileExists = async (u: URL): Promise<boolean> =>
  u.protocol !== 'file:' || typeof Bun === 'undefined' ? true : Bun.file(u).exists();

/**
 * The worker script for code loaded from `base` (this module's URL, or the dist chunk it was
 * bundled into); undefined when none exists, so the caller traces in-line instead of failing.
 */
export async function workerUrl(
  base: string,
  exists: (u: URL) => Promise<boolean> = fileExists,
): Promise<string | undefined> {
  for (const rel of WORKER_PATHS) {
    const u = new URL(rel, base);
    if (await exists(u)) return u.href;
  }
  return undefined;
}

/** Whether a worker keeps the process alive: Bun lets us say, a browser ends it with the page. */
type Hand = Worker & { ref?(): void; unref?(): void };

/** Workers between renders; they do not keep the process alive. */
const idle: Hand[] = [];
/** Most of them kept: the crew of a render that does not say how many threads (path-hero.ts). */
export const IDLE_MOST = 8;

function rest(w: Hand): void {
  if (idle.length >= IDLE_MOST) {
    w.terminate();
    return;
  }
  w.onmessage = null;
  // One that dies here (its script did not load) must not be hired: it would never answer.
  w.onerror = () => {
    const at = idle.indexOf(w);
    if (at >= 0) idle.splice(at, 1);
  };
  w.unref?.();
  idle.push(w);
}

function start(url: string): Hand {
  try {
    return new Worker(url);
  } catch (e) {
    throw fail(e instanceof Error ? e.message : String(e));
  }
}

function hire(url: string): Hand {
  const w = idle.pop() ?? start(url);
  w.ref?.();
  return w;
}

/** Sends `job` to `w`; resolves when `w` has done its share. */
const runOn = (w: Hand, job: CrewJob): Promise<void> =>
  new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent<string>) =>
      e.data === 'done' ? resolve() : reject(fail(e.data));
    w.onerror = (e: ErrorEvent) => reject(fail(e.message));
    w.postMessage(job);
  });

const handOffs: (() => void)[] = [];

/**
 * Resolves when the next render of this process is on its workers: from then until the render is
 * done, this thread has nothing to do for it. Never, when that render runs in-line.
 */
export const handedOff = (): Promise<void> =>
  new Promise((resolve) => {
    handOffs.push(resolve);
  });

/**
 * Do the render `prepare` returns on `threads` workers; resolves with it when it is done. New
 * workers load while `prepare` runs. Its arrays must be in shared memory (shared.ts).
 */
export async function renderThreads(threads: number, prepare: () => RenderJob): Promise<RenderJob> {
  const url =
    threads <= 1 || typeof Worker === 'undefined' || typeof SharedArrayBuffer === 'undefined'
      ? undefined
      : await workerUrl(import.meta.url);
  if (url === undefined) {
    const job = prepare();
    runAlone(stepsOf(job));
    return job;
  }
  const crew: Hand[] = [];
  let job: RenderJob;
  let share: CrewJob;
  try {
    while (crew.length < threads) crew.push(hire(url));
    job = prepare();
    share = { job, crew: crew.length, counters: stepCounters(stepsOf(job).length) };
  } catch (e) {
    crew.forEach(rest);
    throw e;
  }
  try {
    const shares = Promise.all(crew.map((w) => runOn(w, share)));
    for (const tell of handOffs.splice(0)) tell();
    await shares;
  } catch (e) {
    // The others may be waiting at a step for the one that failed: none of them comes back.
    for (const w of crew) w.terminate();
    throw e;
  }
  crew.forEach(rest);
  return job;
}

const fail = (cause: string): Ts23dError =>
  new Ts23dError('T3D_RENDER_OPTIONS', {
    cause: `path-tracer worker failed: ${cause}`,
    fix: 'trace in-line: pathHeroThreaded(asset, { threads: 1 }) or pathHero(asset) from @developerz.ai/ts23d/render (same bytes, one core); report the asset if that fails too',
  });
