// Watch: a failing build does not stop it; a change rebuilds only the recipes whose import graph
// holds the changed file; a new recipe folder builds; flags pass through to every rebuild.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { entriesOf } from './entries.ts';
import { cliEntry } from './package-root.ts';
import { importGraph } from './recipe-inputs.ts';
import { buildFlags, dependants, startWatch } from './watch.ts';

let dir = '';
const put = (rel: string, text: string): string => {
  const p = join(dir, rel);
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
  return p;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 't3d-watch-'));
  put('assets/_lib/rivets.ts', 'export const r = 1;\n');
  put('assets/wolf/legs.ts', "import { r } from '../_lib/rivets.ts';\nexport const l = r;\n");
  put('assets/wolf/wolf.ts', "import { l } from './legs.ts';\nexport const wolf = l;\n");
  put('assets/wolf/wolf.test.ts', "import './wolf.ts';\n");
  put(
    'assets/crate/crate.ts',
    "import type { X } from '../_lib/rivets.ts';\nexport const c = 1;\n",
  );
  put('assets/style.ts', 'export const style = 1;\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function harness(results: number[] = []) {
  const builds: string[][] = [];
  const log: string[] = [];
  const watched: string[] = [];
  const closed: string[] = [];
  let clock = 0;
  const w = startWatch([join(dir, 'assets')], {
    build: async (files) => {
      builds.push(files.map((f) => f.slice(dir.length + 1)));
      return results.shift() ?? 0;
    },
    watch: (d) => {
      watched.push(d.slice(dir.length + 1));
      return { close: () => void closed.push(d.slice(dir.length + 1)) };
    },
    log: (l) => log.push(l),
    // Each reading is 1.5 s after the last: a build takes exactly that.
    now: () => (clock += 1500),
    debounceMs: 1,
  });
  return { w, builds, log, watched, closed };
}

describe('t3d build --watch', () => {
  it('a failing build is reported and the watch goes on', async () => {
    const { w, builds, log } = harness([1, 0]);
    await w.first();
    expect(log).toContain('t3d watch: build exited 1 after 1.5 s; fix and save, still watching');
    w.changed([join(dir, 'assets/crate/crate.ts')]);
    await w.flush();
    expect(builds.at(-1)).toEqual(['assets/crate/crate.ts']);
    expect(log.at(-1)).toBe('t3d watch: crate built in 1.5 s');
    w.close();
  });

  it('a save during its own build stops that build and rebuilds once, whatever the saves', async () => {
    const stopped: boolean[] = [];
    let release = (): void => {};
    const w = startWatch([join(dir, 'assets/crate/crate.ts')], {
      build: (_files, stop) =>
        new Promise((done) => {
          const end = (): void => {
            stopped.push(stop.aborted);
            done(stop.aborted ? 143 : 0);
          };
          stop.addEventListener('abort', end, { once: true });
          release = end;
        }),
      watch: () => ({ close() {} }),
      log: () => {},
      now: () => 0,
      debounceMs: 1,
    });
    const first = w.first();
    await Bun.sleep(0);
    const file = join(dir, 'assets/crate/crate.ts');
    w.changed([file]);
    const second = w.flush();
    while (stopped.length === 0) await Bun.sleep(0);
    await Bun.sleep(0);
    release();
    await Promise.all([first, second]);
    expect(stopped).toEqual([true, false]);
    w.close();
  });

  it("a recipe's new model output rebuilds it, and only it", async () => {
    const { w, builds, watched } = harness();
    await w.first();
    put('assets/wolf/neural/abc/record.json', '{}');
    w.changed([join(dir, 'assets/wolf/neural')]);
    await w.flush();
    expect(builds.at(-1)).toEqual(['assets/wolf/wolf.ts']);
    // From now on the folder itself is watched, for the next key.
    expect(watched).toContain('assets/wolf/neural');
    w.changed([join(dir, 'assets/wolf/neural/def')]);
    await w.flush();
    expect(builds).toHaveLength(3);
    w.close();
  });

  it('a model output edited in place rebuilds its recipe, and only it (a real watcher)', async () => {
    put('assets/wolf/neural/abc/record.json', '{}');
    put('assets/crate/neural/abc/record.json', '{}');
    const builds: string[][] = [];
    let built = (): void => {};
    const w = startWatch([join(dir, 'assets')], {
      build: async (files) => {
        builds.push(files.map((f) => f.slice(dir.length + 1)));
        built();
        return 0;
      },
      watch: (d, on) => watch(d, on),
      log: () => {},
      now: () => 0,
      debounceMs: 20,
    });
    try {
      await w.first();
      const again = new Promise<void>((r) => {
        built = r;
      });
      writeFileSync(join(dir, 'assets/wolf/neural/abc/record.json'), '{"a":1}');
      await again;
      expect(builds.slice(1)).toEqual([['assets/wolf/wolf.ts']]);
    } finally {
      w.close();
    }
  });

  it('an import removed from outside the watched folders rebuilds its recipe when it is back', async () => {
    const shared = "import { r } from '../../shared/parts/rivet.ts';\nexport const c = r;\n";
    put('assets/crate/crate.ts', shared);
    put('shared/parts/rivet.ts', 'export const r = 1;\n');
    const { w, builds, watched } = harness();
    await w.first();
    // The file: its folder stays watched, and the file coming back is a change.
    rmSync(join(dir, 'shared/parts/rivet.ts'));
    w.changed([join(dir, 'shared/parts/rivet.ts')]);
    await w.flush();
    w.changed([put('shared/parts/rivet.ts', 'export const r = 2;\n')]);
    await w.flush();
    const crate = ['assets/crate/crate.ts'];
    expect(builds.slice(1)).toEqual([crate, crate]);
    // The whole folder: only the one above it can say that it is back.
    rmSync(join(dir, 'shared'), { recursive: true });
    w.changed([join(dir, 'shared/parts')]);
    await w.flush();
    expect(watched).toContain('');
    expect(builds.slice(3)).toEqual([crate]); // it cannot be built now, and must say so
    put('shared/parts/rivet.ts', 'export const r = 3;\n');
    w.changed([join(dir, 'shared')]);
    await w.flush();
    expect(builds.at(-1)).toEqual(crate);
    const count = builds.length;
    await w.flush(); // back once is one rebuild
    expect(builds).toHaveLength(count);
    w.close();
  });

  it('a lock or a draft beside the model outputs is no save: nothing rebuilds', async () => {
    const { w, builds } = harness();
    await w.first();
    const at = 'assets/wolf/neural';
    w.changed([put(`${at}/.t3d.lock`, ''), put(`${at}/.t3d-0123456789abcdef.lock`, '')]);
    await w.flush();
    expect(builds).toHaveLength(1);
    w.changed([put(`${at}/abc/record.json`, '{}')]);
    await w.flush();
    expect(builds.slice(1)).toEqual([['assets/wolf/wolf.ts']]);
    w.close();
  });

  it('a folder nothing imports from any more is let go', async () => {
    const { w, watched, closed } = harness();
    await w.first();
    expect(watched).toContain('assets/_lib');
    put('elsewhere/part.ts', 'export const r = 1;\n');
    const legs = "import { r } from '../../elsewhere/part.ts';\nexport const l = r;\n";
    w.changed([put('assets/wolf/legs.ts', legs)]);
    await w.flush();
    expect(watched).toContain('elsewhere');
    put('assets/wolf/legs.ts', 'export const l = 1;\n');
    w.changed([join(dir, 'assets/wolf/legs.ts')]);
    await w.flush();
    expect(closed).toEqual(['elsewhere']);
    w.close();
  });

  it('a recipe folder removed and made again (a branch switch) is watched again', async () => {
    const { w, watched, closed } = harness();
    await w.first();
    rmSync(join(dir, 'assets/crate'), { recursive: true });
    w.changed([join(dir, 'assets/crate')]);
    await w.flush();
    expect(closed).toContain('assets/crate');
    const before = watched.filter((d) => d === 'assets/crate').length;
    put('assets/crate/crate.ts', 'export const c = 2;\n');
    w.changed([join(dir, 'assets/crate')]);
    await w.flush();
    expect(watched.filter((d) => d === 'assets/crate')).toHaveLength(before + 1);
    w.close();
  });

  it('entries: <dir>/<n>/<n>.ts, never _lib, tests or style.ts', () => {
    const e = entriesOf([join(dir, 'assets')]).map((f) => f.slice(dir.length + 1));
    expect(e).toEqual(['assets/crate/crate.ts', 'assets/wolf/wolf.ts']);
  });

  it('entries: a path through a file names nothing, like one that is not there', () => {
    const through = join(dir, 'assets/wolf/wolf.ts/legs');
    expect(entriesOf([through])).toEqual([through]);
    put('assets/crate/crate.ts', "import '../wolf/wolf.ts/legs.ts';\n");
    expect(importGraph([join(dir, 'assets/crate/crate.ts')]).size).toBeGreaterThan(1);
  });

  it('entries: an editor lock file (a link to nowhere) and hidden files are not recipes', () => {
    symlinkSync('user@host.1234', join(dir, 'assets/.#style.ts'));
    symlinkSync('/nowhere/fox.ts', join(dir, 'assets/fox.ts'));
    const e = entriesOf([join(dir, 'assets')]).map((f) => f.slice(dir.length + 1));
    expect(e).toEqual(['assets/crate/crate.ts', 'assets/wolf/wolf.ts']);
  });

  it('a shared part rebuilds only the recipes that import it (type imports do not count)', () => {
    const entries = entriesOf([join(dir, 'assets')]);
    const g = importGraph(entries);
    const hit = (f: string) =>
      dependants(g, entries, [join(dir, f)]).map((x) => x.slice(dir.length + 1));
    expect(hit('assets/_lib/rivets.ts')).toEqual(['assets/wolf/wolf.ts']);
    expect(hit('assets/wolf/legs.ts')).toEqual(['assets/wolf/wolf.ts']);
    expect(hit('assets/crate/crate.ts')).toEqual(['assets/crate/crate.ts']);
    expect(hit('assets/README.md')).toEqual([]);
  });

  it('changes debounce into one rebuild; a new recipe folder builds', async () => {
    const { w, builds } = harness();
    await w.first();
    expect(builds).toEqual([['assets/crate/crate.ts', 'assets/wolf/wolf.ts']]);
    w.changed([join(dir, 'assets/_lib/rivets.ts')]);
    w.changed([join(dir, 'assets/wolf/legs.ts')]);
    put('assets/fox/fox.ts', 'export const fox = 1;\n');
    w.changed([join(dir, 'assets/fox')]);
    await w.flush();
    expect(builds.slice(1)).toEqual([['assets/fox/fox.ts', 'assets/wolf/wolf.ts']]);
    w.close();
  });

  it('rebuilds with the CLI entry that exists: bin.js in the published dist/, bin.ts in src/', () => {
    const dist = mkdtempSync(join(tmpdir(), 't3d-watch-entry-'));
    try {
      mkdirSync(join(dist, 'cli'));
      writeFileSync(join(dist, 'cli', 'bin.js'), '');
      expect(cliEntry(join(dist, 'cli'), 'main.js')).toBe(join(dist, 'cli', 'bin.js'));
      expect(cliEntry(dist, 'main.js')).toBe(join(dist, 'cli', 'bin.js'));
      expect(cliEntry(join(dist, 'none'), 'main.js')).toBe('main.js');
      expect(cliEntry()).toBe(join(import.meta.dir, 'bin.ts'));
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it('flags pass through; --watch and files do not', () => {
    const argv = [
      'build',
      '--watch',
      'assets',
      '--out',
      'models',
      '--profile',
      'godot',
      '--no-shot',
    ];
    expect(buildFlags(argv)).toEqual({
      files: ['assets'],
      flags: ['--out', 'models', '--profile', 'godot', '--no-shot'],
    });
  });
});
