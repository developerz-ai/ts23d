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
import { readNeural } from './media-scan.ts';
import type { BuildRequest, Lod } from './src/compile-protocol.ts';
import { selfTiered } from './src/tier-toggle.ts';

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

/** One for every asset, tier and LOD asked for, in that order. */
export interface Compiled {
  readonly asset: string;
  readonly lod: Lod;
  /** Of an asset whose page offers both. */
  readonly tier?: 'model tier' | 'CPU tier';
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

const CALL = /import\.meta\.glob<[^(]*>\((\[[^\]]*\])\)/;
/** The globs in the text of recipe-modules.ts. */
function patternsIn(text: string): string[] {
  const patterns = CALL.exec(text)?.[1];
  if (!patterns) throw new Error('recipe-modules.ts no longer globs its recipes');
  return Bun.JSON5.parse(patterns) as string[];
}
export const siteGlobs = async (): Promise<string[]> =>
  patternsIn(await Bun.file(here('src/recipe-modules.ts')).text());

/** The recipe files a visitor's worker can import: `patterns` as in recipe-modules.ts, `!` taking away. */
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
      const entries = globbed(patternsIn(text), recipes)
        .filter((f) => folders.some((n) => f === `${n}/${n}.ts`))
        .map(
          (f) => `${JSON.stringify(ROOT + f)}: () => import(${JSON.stringify(join(recipes, f))})`,
        );
      return { contents: text.replace(CALL, () => `{ ${entries.join(', ')} }`), loader: 'ts' };
    });
  },
});

/** One thing the page can ask its worker, and the tier it shows when the page offers two. */
interface Ask {
  readonly request: BuildRequest;
  readonly tier?: Compiled['tier'];
}

/**
 * What the page asks for these assets. A folder with committed model outputs is compiled with them,
 * and, unless it is the `_hybrid` of another asset, without them too: its page has a switch.
 */
export function asksOf({ folder, assets, lods }: Asked, recipes = RECIPES): Ask[] {
  const neural = join(recipes, folder, 'neural');
  const dirs = readNeural(neural).map((n) => `${join(neural, n.key)}/`);
  return assets.flatMap((name) => {
    const target = { kind: 'recipe', name, file: `${folder}/${folder}.ts` } as const;
    const cpu = lods.map((lod): Ask => ({ request: { target, lod } }));
    if (dirs.length === 0) return cpu;
    const withModels = { ...target, neural: { recipe: folder, dirs } };
    const models = lods.map((lod): Ask => ({ request: { target: withModels, lod } }));
    if (!selfTiered({ name, folder }, { [folder]: dirs })) return models;
    return [
      ...models.map((a): Ask => ({ ...a, tier: 'model tier' })),
      ...cpu.map((a): Ask => ({ ...a, tier: 'CPU tier' })),
    ];
  });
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
  o: {
    readonly node: string | null;
    readonly deadline: number;
    readonly recipes?: string;
    /** Where to keep what the page would get for a request: a path without its ending. */
    readonly keep?: (request: BuildRequest) => string | undefined;
  },
): Promise<BrowserRun> {
  const recipes = resolve(o.recipes ?? RECIPES);
  const asks = asked.flatMap((a) => asksOf(a, recipes));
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
    const wanted = asks.map(({ request }) => ({ request, keep: o.keep?.(request) }));
    await writeFile(list, JSON.stringify(wanted));
    const answered = join(out, 'answers.jsonl');
    await writeFile(answered, '');
    const run = o.node
      ? [o.node, `--stack-size=${STACK_KB}`, '--enable-source-maps']
      : [process.execPath];
    const worker = pathToFileURL(join(out, 'compile.worker.mjs')).href;
    const p = Bun.spawn([...run, join(out, 'no-node-child.mjs'), worker, list, answered], {
      stdout: 'ignore', // what recipes log
      stderr: 'pipe',
      timeout: o.deadline,
      killSignal: 'SIGKILL',
    });
    const [wrong, code] = await Promise.all([new Response(p.stderr).text(), p.exited]);
    // Killed while it wrote one, the last line has no end.
    const lines = (await Bun.file(answered).text()).split('\n').slice(0, -1);
    const answers = new Map(lines.map((l) => JSON.parse(l) as Line).map((a) => [a.id, a]));
    const how = p.signalCode
      ? `was killed by ${p.signalCode} (its deadline is ${o.deadline / 1000} s)`
      : `ended with exit ${code}`;
    const told = `the run ${how}\n${wrong.slice(-1500)}`.trim();
    /** Something that a compile left running failed, or never ended: said of the last one. */
    const after = code === 0 ? undefined : `after the last answer ${told}`;
    const compiled = asks.map(({ request: { target, lod }, tier }, id): Compiled => {
      const a = answers.get(id);
      const last = id === asks.length - 1 ? after : undefined;
      const error = a ? (a.error ?? last) : `no answer: ${told}`;
      const said = {
        asset: target.name,
        lod,
        ...(tier ? { tier } : {}),
        triangles: a?.triangles ?? 0,
      };
      return error === undefined ? said : { ...said, error };
    });
    const use = p.resourceUsage();
    return { compiled, cpu: Number(use?.cpuTime.total ?? 0) / 1e6, rss: use?.maxRSS ?? 0 };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
