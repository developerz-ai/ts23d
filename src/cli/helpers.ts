// Other cores for `t3d build` and `t3d shot`. Drawing the images and running QA need the compiled
// recipe and nothing else from the build, so each can run in a process of its own (part.ts) that
// starts when the build starts and compiles the recipe again: on a heavy asset that costs a few
// seconds of another core and saves as much of the agent's waiting. Only on cores the machine queue
// has free (queue/spare.ts), and for a small asset only while its trim sheet is painted. A helper that
// fails costs time only: the build then does that part itself, and reports what goes wrong there. So
// does one whose recipe changed since this run began: it may have judged another revision.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Asset } from '../core/index.ts';
import type { Args } from './args.ts';
import type { Ahead } from './build-one.ts';
import { entriesOf } from './entries.ts';
import { wantsLooks } from './looks.ts';
import { cliEntry } from './package-root.ts';
import { PART, type PartName, type PartResult } from './part.ts';
import { spareCpu } from './queue/index.ts';
import { inputsDiffer, inputsOf } from './recipe-inputs.ts';

/** LOD0 triangles under which a second process costs more than it saves. */
const SMALL = 8000;

export interface Helpers {
  /** Start the parts of one asset; `stop` ends them (its build failed). */
  ahead(file: string, asset: Asset): Ahead & { stop(): void };
  /** Keep a build that waits for its helpers; resolves when the next one may start. */
  keep(build: Promise<void>): Promise<void>;
  /** Resolves when every kept build is done. */
  idle(): Promise<void>;
  /** End what still runs. */
  close(): void;
}

/** What the last build into this --out said LOD0 weighs; undefined: never built. */
function lastTriangles(out: string, asset: string): number | undefined {
  const file = join(out, asset, 'manifest.json');
  if (!existsSync(file)) return undefined;
  try {
    const { triangles } = JSON.parse(readFileSync(file, 'utf8')) as { triangles?: number[] };
    return triangles?.[0];
  } catch {
    return undefined; // not a manifest: the build is about to replace it
  }
}

/** What a run has before it. */
export interface Work {
  /** One recipe file. */
  readonly one?: boolean;
  /** No trim sheet is kept yet, so the build itself is painting one for seconds. */
  readonly paints?: boolean;
}

/** Helpers on `size` cores; `argv` is the build's own line, which every part parses again. */
export function helpersOn(
  size: number,
  args: Args,
  argv: readonly string[],
  { one = false, paints = false }: Work = {},
): Helpers {
  // Before this run loads any recipe.
  const inputs = inputsOf(entriesOf(args.files));
  const changed = (file: string): boolean => {
    const [was, is] = [inputs.get(resolve(file)), inputsOf([file]).get(resolve(file))];
    return !was || !is || inputsDiffer(was, is);
  };
  const running = new Set<Bun.Subprocess<'ignore', 'pipe', 'ignore'>>();
  const waiting: (() => void)[] = [];
  const kept = new Set<Promise<void>>();
  let closed = false;
  const endAll = (): void => {
    closed = true;
    for (const p of running) p.kill();
    for (const wake of waiting.splice(0)) wake();
  };
  // Stopped from outside (`--watch` starts over on a save): the helpers must not go on alone.
  const onTerm = (): void => {
    endAll();
    process.exit(143);
  };
  process.once('SIGTERM', onTerm);

  const run = async (
    part: PartName,
    file: string,
    asset: string,
    stop: AbortSignal,
  ): Promise<PartResult | undefined> => {
    while (running.size >= size) await new Promise<void>((r) => waiting.push(r));
    if (closed || stop.aborted) {
      waiting.shift()?.(); // the core it was woken for goes to the next in line
      return undefined;
    }
    let p: Bun.Subprocess<'ignore', 'pipe', 'ignore'> | undefined;
    try {
      p = Bun.spawn([process.execPath, cliEntry(), PART, part, file, asset, ...argv], {
        stdio: ['ignore', 'pipe', 'ignore'],
        signal: stop,
      });
      running.add(p);
      const [text, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
      if (code !== 0 || changed(file)) return undefined;
      return (JSON.parse(text) as { data: PartResult }).data;
    } catch {
      return undefined; // not started, or no whole envelope: the build does the part itself
    } finally {
      if (p) running.delete(p);
      waiting.shift()?.();
    }
  };

  // The build does the lighter part itself when there is one core, or one asset, to spare.
  const drawn = wantsLooks(args);
  const order: readonly PartName[] = !drawn
    ? ['qa']
    : args.cmd === 'shot'
      ? ['qa', 'looks']
      : ['looks', 'qa'];
  const parts = order.slice(0, args.cmd === 'shot' && one ? 1 : size);
  let painting = paints; // while the first asset is built; its sheet is kept for the others
  return {
    ahead(file, { name, budget }) {
      const stop = new AbortController();
      // Never built: what it may weigh at most.
      const small = (lastTriangles(args.out, name) ?? budget.triangles[0]) < SMALL;
      const start = (part: PartName, worth: boolean) =>
        parts.includes(part) && worth ? run(part, file, name, stop.signal) : undefined;
      const looks = start('looks', !small || painting)?.then((r) =>
        r?.looks?.map(({ key, file: f, base64 }) => ({
          key,
          file: f,
          png: new Uint8Array(Buffer.from(base64, 'base64')),
        })),
      );
      const findings = start('qa', !small)?.then((r) => r?.findings);
      painting = false;
      return {
        ...(looks ? { looks } : {}),
        ...(findings ? { findings } : {}),
        stop: () => stop.abort(),
      };
    },
    async keep(build) {
      const entry: Promise<void> = build.finally(() => kept.delete(entry));
      kept.add(entry);
      // Each kept build holds its compiled LODs in memory: no more of them than cores.
      if (kept.size > size) await Promise.race(kept);
    },
    async idle() {
      await Promise.all(kept);
    },
    close() {
      endAll();
      process.removeListener('SIGTERM', onTerm);
    },
  };
}

/** Helpers on the cores that are free now, given back when `task` ends; undefined when none are. */
export async function withHelpers<T>(
  args: Args,
  argv: readonly string[],
  { files, paints = false }: { readonly files: number; readonly paints?: boolean },
  task: (helpers: Helpers | undefined) => Promise<T>,
  free: typeof spareCpu = spareCpu,
): Promise<T> {
  const spare = await free(
    files > 1 ? files * 2 : wantsLooks(args) && args.cmd === 'build' ? 2 : 1,
  );
  if (!spare) return task(undefined);
  let helpers: Helpers | undefined;
  try {
    try {
      helpers = helpersOn(spare.weight, args, argv, { one: files === 1, paints });
    } catch {
      // An input that cannot be read (a folder without permission): whether one changed could not be
      // told, so the build works alone, and reports the file if it needs it.
    }
    return await task(helpers);
  } finally {
    helpers?.close();
    await spare.release();
  }
}
