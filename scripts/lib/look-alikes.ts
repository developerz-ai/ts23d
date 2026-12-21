// `bunx <name>` runs whatever npm package has that name when the project's own tool is not installed:
// `biome` and `tsc` are unrelated packages there, and `biome` exits 0, so a lint step went green having
// linted nothing (D629). Repo files run the installed binary: a package.json script, or
// node_modules/.bin/<name>.

import type { Violation } from './files.ts';

/** Binaries of this repo's devDependencies whose name is another package (or none) on npm. */
const TOOLS = ['biome', 'tsc', 'lefthook', 'vite'];
const BUNX = new RegExp(
  `\\b(?:bunx|bun['", ]+x)['", ]+(?:--no-install['", ]+)?(${TOOLS.join('|')})\\b(?!@)`,
  'g',
);

export const lookAlikes = (s: { readonly file: string; readonly text: string }): Violation[] =>
  [...s.text.matchAll(BUNX)].map((m) => ({
    file: s.file,
    line: s.text.slice(0, m.index).split('\n').length,
    message: `\`bunx ${m[1]}\` runs an unrelated npm package when dependencies are not installed`,
    fix: `use the package.json script, or node_modules/.bin/${m[1]}`,
  }));

/** What runs or is copied into a shell: hooks, workflows, scripts, and what agents are told to type. */
export async function lookAlikeSources(): Promise<{ file: string; text: string }[]> {
  const files = ['lefthook.yml', 'package.json', 'CLAUDE.md', 'CONTRIBUTING.md'];
  for (const g of ['.github/**/*.yml', '.claude/**/*.md', 'bin/*', 'scripts/**/*.ts'])
    for await (const f of new Bun.Glob(g).scan({ dot: true }))
      if (!/\.test\.ts$|look-alikes\.ts$|^\.claude\/worktrees\//.test(f)) files.push(f);
  return Promise.all(
    files.sort().map(async (file) => ({ file, text: await Bun.file(file).text() })),
  );
}
