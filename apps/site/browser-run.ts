// Compiles recipes the way a visitor's browser does: the real compile worker, bundled with the site's
// aliases and with what Vite's glob takes, runs in Node without what a browser lacks
// (src/no-node-child.ts) and on the stack Chrome gives a worker. The recipe gate asks this about every
// recipe (scripts/lib/unit-browser.ts), the gallery's own test about those that meet its stand-ins.

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { BunPlugin } from 'bun';
import { ALIASES } from './aliases.ts';
import type { BuildRequest, Lod } from './src/compile-protocol.ts';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
export const RECIPES = here('../../recipes');
/** KB of stack that Blink gives the V8 of a worker. Node's own default is twice that, Bun's more. */
const STACK_KB = 500;
/** How recipe-modules.ts and its globs name the recipes folder. */
const ROOT = '../../../recipes/';

export interface Asked {
  /** Under `recipes`; its entry is `<folder>/<folder>.ts`. */
  readonly folder: string;
  readonly assets: readonly string[];
  readonly lods: readonly Lod[];
}

/** One for every asset and LOD asked for, in that order. */
export interface Compiled {
  readonly asset: string;
  readonly lod: Lod;
  readonly triangles: number;
  /** Why there is no such asset in a browser: the worker's message, and where it was thrown. */
  readonly error?: string;
}

export interface BrowserRun {
  readonly compiled: readonly Compiled[];
  /** CPU seconds and peak resident bytes of the run. */
  readonly cpu: number;
  readonly rss: number;
}

/** The recipe files a visitor's worker can import: the globs of recipe-modules.ts, `!` taking away. */
export function globbed(patterns: readonly string[], recipes = RECIPES): string[] {
  const under = (p: string): Bun.Glob => {
    if (!p.startsWith(ROOT)) throw new Error(`recipe-modules.ts globs ${p}, outside ${ROOT}`);
    return new Bun.Glob(p.slice(ROOT.length));
  };
  const not = patterns.filter((p) => p.startsWith('!')).map((p) => under(p.slice(1)));
  const files = patterns
    .filter((p) => !p.startsWith('!'))
    .flatMap((p) => [...under(p).scanSync({ cwd: recipes })])
    .filter((f) => !not.some((g) => g.match(f)));
  return [...new Set(files)].sort();
}

const NOTHING = 'no-stand-in';
/** What a module of Node or Bun without an alias is: harmless until it is used, as in Vite. (Bun would
 *  quietly give some a polyfill, and refuse to bundle others.) */
const noStandIn = (path: string): string => `module.exports = Object.create(new Proxy({}, {
  get(_, name) {
    if (typeof name === 'symbol' || name === '__esModule') return undefined;
    throw new Error('${path} has no stand-in in apps/site/aliases.ts, and ' + name + ' of it is used');
  },
}));`;

/** The site's aliases, and Vite's `import.meta.glob` written out, for the entries of `folders`. */
const asOnTheSite = (folders: readonly string[], recipes: string): BunPlugin => ({
  name: 'as-on-the-site',
  setup(build) {
    for (const { find, replacement } of ALIASES)
      build.onResolve({ filter: find }, ({ path }) => ({ path: path.replace(find, replacement) }));
    build.onResolve({ filter: /^(node:|bun:|bun$)/ }, ({ path }) => ({ path, namespace: NOTHING }));
    build.onLoad({ filter: /./, namespace: NOTHING }, ({ path }) => ({
      contents: noStandIn(path),
      loader: 'js',
    }));
    build.onLoad({ filter: /recipe-modules\.ts$/ }, async ({ path }) => {
      const text = await Bun.file(path).text();
      const call = /import\.meta\.glob<[^(]*>\((\[[^\]]*\])\)/;
      const patterns = call.exec(text)?.[1];
      if (!patterns) throw new Error('recipe-modules.ts no longer globs its recipes');
      const entries = globbed(Bun.JSON5.parse(patterns) as string[], recipes)
        .filter((f) => folders.some((n) => f === `${n}/${n}.ts`))
        .map(
          (f) => `${JSON.stringify(ROOT + f)}: () => import(${JSON.stringify(join(recipes, f))})`,
        );
      return { contents: text.replace(call, () => `{ ${entries.join(', ')} }`), loader: 'ts' };
    });
  },
});

/** What the page asks its worker: with the folder's committed model outputs when it has any. */
function requestsOf({ folder, assets, lods }: Asked, recipes: string): BuildRequest[] {
  const neural = join(recipes, folder, 'neural');
  const records = [...new Bun.Glob(`${folder}/neural/*/record.json`).scanSync({ cwd: recipes })];
  const dirs = records.sort().map((f) => `${join(neural, f.split('/')[2] ?? '')}/`);
  const target = { kind: 'recipe', file: `${folder}/${folder}.ts` } as const;
  return assets.flatMap((name) =>
    lods.map((lod) => ({
      target: { ...target, name, ...(dirs.length > 0 ? { neural: { recipe: folder, dirs } } : {}) },
      lod,
    })),
  );
}

/** A line of the child: the answer to request `id`. */
interface Line {
  readonly id: number;
  readonly triangles?: number;
  readonly error?: string;
}

/**
 * Compile `asked` in one process of `node` (without one, in Bun, which has more stack), which is
 * killed when it is not done in `deadline` ms.
 */
export async function compileInBrowser(
  asked: readonly Asked[],
  o: { readonly node: string | null; readonly deadline: number; readonly recipes?: string },
): Promise<BrowserRun> {
  const recipes = resolve(o.recipes ?? RECIPES);
  const requests = asked.flatMap((a) => requestsOf(a, recipes));
  const out = await mkdtemp(join(tmpdir(), 't3d-browser-'));
  try {
    const mjs = { outdir: out, naming: '[name].mjs' } as const;
    await Bun.build({ ...mjs, entrypoints: [here('src/no-node-child.ts')], target: 'node' });
    await Bun.build({
      ...mjs,
      entrypoints: [here('src/compile.worker.ts')],
      target: 'browser',
      define: { Bun: 'undefined' },
      sourcemap: 'inline',
      plugins: [
        asOnTheSite(
          asked.map((a) => a.folder),
          recipes,
        ),
      ],
    });
    const list = join(out, 'requests.json');
    await writeFile(list, JSON.stringify(requests));
    const run = o.node
      ? [o.node, `--stack-size=${STACK_KB}`, '--enable-source-maps']
      : [process.execPath];
    const worker = pathToFileURL(join(out, 'compile.worker.mjs')).href;
    const p = Bun.spawn([...run, join(out, 'no-node-child.mjs'), worker, list], {
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: o.deadline,
      killSignal: 'SIGKILL',
    });
    const [said, wrong, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    const lines = said.split('\n').filter((l) => l.startsWith('{'));
    const answers = new Map(lines.map((l) => JSON.parse(l) as Line).map((a) => [a.id, a]));
    const how = p.signalCode
      ? `was killed by ${p.signalCode} (its deadline is ${o.deadline / 1000} s)`
      : `ended with exit ${code}`;
    const compiled = requests.map(({ target, lod }, id): Compiled => {
      const a = answers.get(id);
      const error = a ? a.error : `no answer: the run ${how}\n${wrong.slice(-1500)}`.trim();
      const said = { asset: target.name, lod, triangles: a?.triangles ?? 0 };
      return error === undefined ? said : { ...said, error };
    });
    const use = p.resourceUsage();
    return { compiled, cpu: Number(use?.cpuTime.total ?? 0) / 1e6, rss: use?.maxRSS ?? 0 };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
