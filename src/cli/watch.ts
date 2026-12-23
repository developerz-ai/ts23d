// `t3d build --watch <recipes…|dir>`: build once, then rebuild on save. A change to any file in a
// recipe's import graph (its own sibling modules, `_lib/` parts, the style bible) or in its neural/
// folder rebuilds exactly the recipe entries it belongs to, debounced, and says how long it took. A
// save while its recipe builds stops that build and starts over: nobody waits for an old shape
// (an asset's files are put in place together at its end, build-one.ts, so a stopped build leaves
// the last whole one). Each rebuild is a child `t3d build` with the same flags, so watch writes the
// same bytes as a plain build; a failing recipe prints its findings and the watch goes on. A directory argument means its entries (entries.ts).

import { existsSync, readdirSync, type WatchListener, watch } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { Ts23dError } from '../core/index.ts';
import { entriesOf, isDir, statOf } from './entries.ts';
import { SWITCHES, usage, VALUED } from './flags.ts';
import { cliEntry } from './package-root.ts';
import { importGraph, neuralOf } from './recipe-inputs.ts';
import { isScratch } from './scratch.ts';

/** The entries to rebuild for a set of changed files, in entry order. */
export function dependants(
  graph: ReadonlyMap<string, ReadonlySet<string>>,
  entries: readonly string[],
  changed: Iterable<string>,
): string[] {
  const files = [...changed].map((f) => resolve(f));
  const hit = new Set(files.flatMap((f) => [...(graph.get(f) ?? [])]));
  return entries.filter(
    (e) => hit.has(resolve(e)) || files.some((f) => `${f}${sep}`.startsWith(neuralOf(e) + sep)),
  );
}

/** argv minus `build`, `--watch` and the positional files: the flags every rebuild repeats. */
export function buildFlags(argv: readonly string[]): { files: string[]; flags: string[] } {
  const files: string[] = [];
  const flags: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--watch') continue;
    if (VALUED.includes(a)) flags.push(a, argv[++i] ?? '');
    else if (SWITCHES.includes(a) || a.startsWith('-')) flags.push(a);
    else files.push(a);
  }
  return { files, flags };
}

export interface WatchDeps {
  /** One child build of `files`; resolves to its exit code. `stop` ends it early. */
  readonly build: (files: readonly string[], stop: AbortSignal) => Promise<number>;
  readonly watch: (dir: string, on: WatchListener<string>) => { close(): void };
  readonly log: (line: string) => void;
  readonly now: () => number;
  readonly debounceMs: number;
}

const childBuild =
  (flags: readonly string[]) =>
  async (files: readonly string[], stop: AbortSignal): Promise<number> => {
    const p = Bun.spawn([process.execPath, cliEntry(), 'build', ...files, ...flags], {
      stdio: ['ignore', 'inherit', 'inherit'],
      signal: stop,
    });
    return p.exited;
  };

/** A running watch: `changed(files)` is what the file watcher calls; `close()` stops it. */
export function startWatch(paths: readonly string[], deps: WatchDeps) {
  const roots = paths.filter(isDir);
  let entries = entriesOf(paths);
  let graph = importGraph(entries);
  /** Imports that are not there. One that comes back, or goes with its whole folder, is a change. */
  const missing = (): Set<string> => new Set([...graph.keys()].filter((f) => !existsSync(f)));
  let gone = missing();
  /** Folder → its watcher, and which folder that was: a branch switch removes and remakes them. */
  const watchers = new Map<string, { readonly ino: number; close(): void }>();
  let pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Entries waiting for the build that runs now: saves during it end in one rebuild. */
  let due = new Set<string>();
  let current: { readonly files: readonly string[]; readonly stop: AbortController } | undefined;
  let running: Promise<void> = Promise.resolve();

  const rebuild = async (files: readonly string[]): Promise<void> => {
    if (!files.length) return;
    const stop = new AbortController();
    current = { files, stop };
    const names = files.map((f) => basename(f, '.ts')).join(', ');
    deps.log(`t3d watch: building ${names}`);
    const start = deps.now();
    const code = await deps.build(files, stop.signal);
    current = undefined;
    if (stop.signal.aborted) return; // everything in it was saved again: the next build has it
    const took = `${((deps.now() - start) / 1000).toFixed(1)} s`;
    deps.log(
      code === 0
        ? `t3d watch: ${names} built in ${took}`
        : `t3d watch: build exited ${code} after ${took}; fix and save, still watching`,
    );
  };
  const subdirs = (r: string): string[] =>
    readdirSync(r)
      .map((n) => join(r, n))
      .filter(isDir);
  /** `d`, or the nearest folder above it that is there. */
  const existing = (d: string): string => (isDir(d) || dirname(d) === d ? d : existing(dirname(d)));
  const follow = (): void => {
    const dirs = [
      ...roots.filter(isDir),
      ...roots
        .filter(isDir)
        .flatMap(subdirs)
        .filter((d) => !isScratch(basename(d))),
      ...entries.map(neuralOf),
      // Each output's own folder: a record edited in place, or checked out again.
      ...entries
        .map(neuralOf)
        .filter(isDir)
        .flatMap(subdirs)
        .filter((d) => !isScratch(basename(d))),
      ...[...graph.keys()].map((f) => existing(dirname(f))),
    ];
    const wanted = new Map<string, number>();
    for (const dir of dirs.map((d) => resolve(d))) {
      const s = statOf(dir);
      if (s?.isDirectory()) wanted.set(dir, s.ino);
    }
    for (const [dir, w] of watchers) {
      if (wanted.get(dir) === w.ino) continue; // gone, made again, or no longer imported from
      w.close();
      watchers.delete(dir);
    }
    for (const [dir, ino] of wanted) {
      if (watchers.has(dir)) continue;
      const w = deps.watch(dir, (_e, name) => name && changed([join(dir, name)]));
      watchers.set(dir, { ino, close: () => w.close() });
    }
  };
  const drain = async (): Promise<void> => {
    while (due.size > 0) {
      const files = entries.filter((e) => due.has(e) && existsSync(e));
      due = new Set();
      await rebuild(files);
    }
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    const now = [...pending, ...[...graph.keys()].filter((f) => existsSync(f) === gone.has(f))];
    pending = new Set();
    entries = entriesOf(paths); // new recipe folders join, deleted ones leave
    const fresh = entries.filter((e) => !graph.has(resolve(e)));
    const hit = new Set([...dependants(graph, entries, now), ...fresh]);
    graph = importGraph(entries);
    gone = missing();
    follow();
    for (const e of hit) due.add(e);
    if (current?.files.every((f) => hit.has(f))) current.stop.abort();
    running = running.then(drain);
    return running;
  };
  const changed = (files: readonly string[]): void => {
    // A draft or a lock beside an input is not one: a paid job may hold its lock for an hour.
    for (const f of files.map((x) => resolve(x)))
      if (graph.has(f) || !f.split(sep).some(isScratch)) pending.add(f);
    if (pending.size === 0) return;
    clearTimeout(timer);
    timer = setTimeout(flush, deps.debounceMs);
  };
  follow();
  return {
    first: (): Promise<void> => {
      due = new Set(entries);
      running = running.then(drain);
      return running;
    },
    changed,
    flush,
    close: (): void => {
      clearTimeout(timer);
      for (const w of watchers.values()) w.close();
    },
  };
}

/** `t3d build --watch …`: never returns on its own (Ctrl-C stops it). */
export async function watchMain(argv: readonly string[]): Promise<number> {
  const { files, flags } = buildFlags(argv);
  if (files.length === 0)
    throw usage(
      't3d build --watch needs recipe files or a folder',
      'pass one: t3d build --watch assets --out models',
    );
  const missing = files.find((f) => !existsSync(f));
  if (missing)
    throw new Ts23dError('T3D_RECIPE_NOT_FOUND', {
      cause: `no recipe file or folder at ${missing}`,
      fix: 'check the path; t3d init puts recipes in assets/<name>/<name>.ts',
    });
  const w = startWatch(files, {
    build: childBuild(flags),
    watch: (dir, on) => watch(dir, on),
    log: (line) => console.error(line),
    now: () => performance.now(),
    debounceMs: 150,
  });
  await w.first();
  console.error('t3d watch: watching; save a recipe to rebuild it (Ctrl-C stops)');
  return new Promise<number>(() => {});
}
