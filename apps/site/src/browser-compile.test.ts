// The gallery compiles recipes in the visitor's browser. Bun has Buffer, process and node:zlib, so a
// recipe that needs one of them passes every other test and fails on the page. Here the real worker
// is bundled with the site's own aliases and compiles without them: every recipe that reads model
// outputs, which are fetched, hashed and unpacked before the first triangle.

import { expect, it } from 'bun:test';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BunPlugin } from 'bun';
import { ALIASES } from '../aliases.ts';
import type { BuildRequest } from './compile-protocol.ts';

const RECIPES = fileURLToPath(new URL('../../../recipes', import.meta.url));

/** The folders whose recipes read committed model outputs. */
async function hybrids(): Promise<string[]> {
  const found = new Bun.Glob('*/neural/*/record.json').scan({ cwd: RECIPES });
  return [...new Set((await Array.fromAsync(found)).map((f) => f.split('/')[0] ?? ''))].sort();
}

/** The site's aliases, and Vite's `import.meta.glob` written out for `folders`. */
const asOnTheSite = (folders: readonly string[]): BunPlugin => ({
  name: 'as-on-the-site',
  setup(build) {
    for (const { find, replacement } of ALIASES)
      build.onResolve({ filter: find }, ({ path }) => ({ path: path.replace(find, replacement) }));
    build.onLoad({ filter: /recipe-modules\.ts$/ }, async ({ path }) => {
      const entries = folders.map((f) => {
        const from = JSON.stringify(`../../../recipes/${f}/${f}.ts`);
        return `${from}: () => import(${from})`;
      });
      const text = await Bun.file(path).text();
      const globbed = /import\.meta\.glob<[^(]*>\(\[[^\]]*\]\)/;
      if (!globbed.test(text)) throw new Error('recipe-modules.ts no longer globs its recipes');
      return { contents: text.replace(globbed, `{ ${entries.join(', ')} }`), loader: 'ts' };
    });
  },
});

it('compiles every recipe with model outputs without Buffer, process or node:zlib', async () => {
  const folders = await hybrids();
  expect(folders).toContain('dragon_hybrid');
  const out = await mkdtemp(join(tmpdir(), 't3d-worker-'));
  try {
    const built = await Bun.build({
      entrypoints: [fileURLToPath(new URL('./compile.worker.ts', import.meta.url))],
      outdir: out,
      target: 'browser',
      define: { Bun: 'undefined' },
      plugins: [asOnTheSite(folders)],
    });
    const requests = await Promise.all(
      folders.map(async (name): Promise<BuildRequest> => {
        const keys = await readdir(join(RECIPES, name, 'neural'), { withFileTypes: true });
        const dirs = keys.flatMap((k) =>
          k.isDirectory() ? [`${join(k.parentPath, k.name)}/`] : [],
        );
        const target = { kind: 'recipe', name, file: `${name}/${name}.ts` } as const;
        return { target: { ...target, neural: { recipe: name, dirs } }, lod: 2 };
      }),
    );
    const list = join(out, 'requests.json');
    await writeFile(list, JSON.stringify(requests));
    const child = Bun.spawn(
      ['bun', join(import.meta.dir, 'no-node-child.ts'), built.outputs[0]?.path ?? '', list],
      { stdout: 'pipe', stderr: 'pipe' },
    );
    const [said, wrong] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    const answers = said
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line || '{}'));
    expect({ wrong, failed: answers.filter((a) => !a.ok) }).toEqual({ wrong: '', failed: [] });
    expect(answers.map((a) => a.target.name)).toEqual(folders);
    expect(answers.every((a) => a.triangles > 100)).toBe(true);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 120_000);
