// What a doc may refer to, read from the code itself: the file tree, package.json scripts, gate
// steps, `t3d` commands with the flags their help lists, T3D_* codes, and each entry point's exports.
// Exports are parsed, not imported: reading the barrels takes milliseconds, loading them does not.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Glob } from 'bun';
import { COMMANDS, commandHelp } from '../../src/cli/help.ts';
import { ENV_NAMES } from '../conventions.ts';
import { STEPS } from '../verify.ts';
import { type DocPage, slugsOf } from './docs-markdown.ts';

export interface DocFacts {
  /** A file, a folder, or a glob that matches something. */
  readonly exists: (path: string) => boolean;
  /** The anchors of a markdown page. */
  readonly headings: (path: string) => ReadonlySet<string>;
  /** A fix naming where a missing file went, when its basename exists elsewhere. */
  readonly near: (path: string) => string | undefined;
  readonly scripts: ReadonlySet<string>;
  readonly steps: ReadonlySet<string>;
  /** Command → the flags it takes. */
  readonly commands: ReadonlyMap<string, ReadonlySet<string>>;
  readonly codes: ReadonlySet<string>;
  /** Entry point ('' is the root) → exported names. */
  readonly exports: ReadonlyMap<string, ReadonlySet<string>>;
  /** Is this identifier anywhere in the library, the recipes, the scripts or the examples? */
  readonly knows: (name: string) => boolean;
}

const read = (path: string): string => readFileSync(path, 'utf8');

function memo<V>(make: (key: string) => V): (key: string) => V {
  const seen = new Map<string, V>();
  return (key) => {
    if (!seen.has(key)) seen.set(key, make(key));
    return seen.get(key) as V;
  };
}

/** Every command prints these in its help or reads them before it starts. */
const EVERYWHERE = ['--json', '--help', '--no-wait', '--max-wait'];

const commandFlags = (): Map<string, Set<string>> =>
  new Map(
    COMMANDS.map((cmd) => {
      const flags = JSON.stringify(commandHelp(cmd) ?? {}).match(/--[a-z][\w-]*/g) ?? [];
      return [cmd, new Set([...flags, ...EVERYWHERE])];
    }),
  );

const DECLARED =
  /^export (?:declare )?(?:abstract )?(?:async )?(?:const|let|function\*?|class|interface|type|enum) (\w+)/gm;
const LISTED = /^export (?:type )?\{([^}]*)\}/gm;
const NAMESPACE = /^export \* as (\w+) from/gm;
const STAR = /^export (?:type )?\* from '(\.[^']+)'/gm;

/** Names a barrel exports: declared, listed, `* as`, and whatever its `export *` files export. */
export function exportsOf(file: string): Set<string> {
  const text = read(file).replace(/\/\/.*$/gm, '');
  const all = (re: RegExp): string[] => [...text.matchAll(re)].map((m) => m[1] ?? '');
  const listed = all(LISTED).flatMap((names) =>
    names.split(',').map((n) => /(\w+)\s*$/.exec(n)?.[1] ?? ''),
  );
  const starred = all(STAR).flatMap((from) => [
    ...exportsOf(new URL(from, `file:///${file}`).pathname.slice(1)),
  ]);
  const out = new Set([...all(DECLARED), ...listed, ...all(NAMESPACE), ...starred]);
  out.delete('');
  return out;
}

/** Each package.json entry point's source barrel: `./dist/qa/index.js` is built from `src/qa/index.ts`. */
function entryPoints(exported: Record<string, unknown>): Map<string, Set<string>> {
  return new Map(
    Object.entries(exported).flatMap(([key, target]) => {
      const built = /^\.\/dist\/(.+)\.js$/.exec(
        (target as { default?: string }).default ?? '',
      )?.[1];
      return built
        ? [[key === '.' ? '' : key.slice(2), exportsOf(`src/${built}.ts`)] as const]
        : [];
    }),
  );
}

const SKIP = new Set([
  'node_modules',
  'dist',
  '.git',
  'tmp',
  'out',
  '.ts23d',
  '.codegraph',
  'worktrees',
]);

function basenames(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir || '.', { withFileTypes: true })) {
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (SKIP.has(e.name)) continue;
      if (e.isDirectory()) walk(path);
      else out.set(e.name, [...(out.get(e.name) ?? []), path]);
    }
  };
  walk('');
  return out;
}

const sources = (glob: string): string[] =>
  [...new Glob(glob).scanSync()].filter((f) => !/node_modules|\/(dist|out)\/|\.test\.ts$/.test(f));

/** The library is split into identifiers; the rest is only searched for a name the library lacks. */
function identifiers(): (name: string) => boolean {
  const own = new Set<string>();
  for (const f of sources('src/**/*.ts'))
    for (const word of read(f).match(/[A-Za-z_]\w+/g) ?? []) own.add(word);
  let others: string | undefined;
  return memo((name) => {
    if (own.has(name)) return true;
    others ??= sources('{recipes,scripts,examples,apps}/**/*.{ts,py}').map(read).join('\n');
    return new RegExp(`\\b${name}\\b`).test(others);
  });
}

export function docFacts(): DocFacts {
  const pkg = JSON.parse(read('package.json')) as {
    scripts: Record<string, string>;
    exports: Record<string, unknown>;
  };
  /** Scripts `t3d init` writes into a game project: the guide tells its reader to run them. */
  const written = read('src/cli/init-cmd.ts').match(/(?<=')assets(:\w+)?(?=':)/g) ?? [];
  /** Whole codes only: `T3D_QA_*` and `T3D_QA_<GATE>` in a sentence name a family. */
  const errors =
    read('docs/architecture/errors.md').match(/T3D_[A-Z0-9]+(?:_[A-Z0-9]+)*(?![\w*<…])/g) ?? [];
  let names: Map<string, string[]> | undefined;
  return {
    exists: memo((path) =>
      /[*{]/.test(path)
        ? !new Glob(path).scanSync({ dot: true, onlyFiles: false }).next().done
        : existsSync(path),
    ),
    headings: memo((path) => slugsOf(read(path))),
    near: (path) => {
      names ??= basenames();
      const at = names.get(path.slice(path.lastIndexOf('/') + 1)) ?? [];
      return at.length > 0 && at.length <= 3 ? `did you mean ${at.join(' or ')}?` : undefined;
    },
    scripts: new Set([...Object.keys(pkg.scripts), ...written]),
    steps: new Set<string>(STEPS.map((s) => s.name)),
    commands: commandFlags(),
    codes: new Set([...ENV_NAMES, ...errors]),
    exports: entryPoints(pkg.exports),
    knows: identifiers(),
  };
}

const ROOT = [
  'README.md',
  'CLAUDE.md',
  'CONTRIBUTING.md',
  'PUBLISHING.md',
  'llms.txt',
  'recipes/README.md',
];

/** What an agent reads. Dated plans and generated release pages record the past: not checked. */
export function docPages(): DocPage[] {
  const found = ['docs/**/*.md', 'recipes/*/README.md', '.claude/{skills,agents,commands}/**/*.md']
    .flatMap((g) => [...new Glob(g).scanSync({ dot: true })])
    .filter((f) => !/^docs\/(plans\/2|changelog\/)/.test(f));
  return [...ROOT, ...found].sort().map((file) => ({ file, text: read(file) }));
}
