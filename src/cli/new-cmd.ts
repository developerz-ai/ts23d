// `t3d new <name> [--dir <folder>]`: one recipe folder, ready to reshape: README.md (the dossier,
// written before the shape: specs with sources, photos, parts) and <name>.ts, a small real object
// (a lidded 600 × 400 mm Euro container) that passes every QA gate as it is, so the first build
// proves the setup and every later finding is about your own change. Never overwrites a file.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { usage } from './flags.ts';
import { envelope } from './report.ts';
import { shellLine, unknownWord } from './suggest.ts';
import { writeNew } from './write-file.ts';

export interface NewResult {
  readonly recipe: string;
  readonly created: readonly string[];
  /** Files that were there already, left as they are. */
  readonly kept: readonly string[];
  readonly next: string;
}

const title = (name: string): string => {
  const words = name.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const SOURCE = 'https://en.wikipedia.org/wiki/Euro_container';

/** The dossier, in the shape recipes/README.md asks for, filled for the starter. */
export const dossier = (name: string): string => `# ${title(name)}

Written by \`t3d new\` for its starter shape, a lidded 600 × 400 mm Euro container. Replace every row
with the real thing you are building, before you change the recipe: the recipe's \`real\`, \`measures\`
and \`sources\` are copied from here, and QA holds the model to them.

## Identity
Which variant (maker, model, year) and why. The 3–5 features that make it this object.

## Specs
| Dimension | Value (m) | Source |
|---|---|---|
| overall length | 0.600 | ${SOURCE} |
| width | 0.400 | ${SOURCE} |
| height with lid | 0.320 | ${SOURCE} |
| lid thickness | 0.020 | estimate from photos |

## Photos (by view)
| View | URL | Notes |
|---|---|---|
| side elevation | | link it, never commit it |
| front 3/4 | | |
| detail | | |

## Parts the engine needs
\`body\`, \`lid\`, \`grips\` (LOD0 and LOD1).

## Open questions
What the sources disagree on, and which value was chosen.
`;

/** What the starter imports: an asset of one of these names is exported as `<name>_asset`. */
const IMPORTS = ['box', 'defineAsset', 'grime', 'hex', 'merge', 'touches'];

export const starter = (
  name: string,
): string => `// ${title(name)}: the starter shape of \`t3d new\` (a lidded Euro container). Sizes and sources: README.md.
import { ${IMPORTS.join(', ')} } from '@developerz.ai/ts23d';

const BLUE = hex('#3d6680');
const GREY = hex('#5a5f63');
const DARK = hex('#2f3336');

// Metres, Z up, +X front.
const LENGTH = 0.6;
const WIDTH = 0.4;
const HEIGHT = 0.32;
const LID = 0.02;

export const ${IMPORTS.includes(name) ? `${name}_asset` : name} = defineAsset({
  name: '${name}',
  kind: 'prop',
  description: 'lidded 600 × 400 mm Euro container',
  sources: ['${SOURCE}'],
  real: {
    length: LENGTH,
    width: WIDTH,
    height: HEIGHT,
    measures: [
      { label: 'lid thickness', axis: 'z', value: LID, parts: ['lid'], source: 'README.md' },
    ],
  },
  budget: { triangles: [600, 200, 24] },
  checks: [touches('lid', 'body')],
  build(ctx) {
    const wall = HEIGHT - LID;
    const body = box({ size: [LENGTH - 0.02, WIDTH - 0.02, wall], color: BLUE });
    ctx.part('body', ctx.lod === 2 ? body : grime(body, { ground: 0.08 }));
    ctx.part('lid', box({ size: [LENGTH, WIDTH, LID], at: [0, 0, wall], color: GREY }));
    // Far away the outline is enough: read ctx.lod and emit less, never decimate.
    if (ctx.lod === 2) return;
    const grip = (side: number) =>
      box({
        size: [0.012, 0.12, 0.03],
        at: [side * (LENGTH / 2 - 0.008), 0, wall - 0.08],
        color: DARK,
      });
    ctx.part('grips', merge([grip(1), grip(-1)]));
  },
});
`;

const SNAKE = /^[a-z][a-z0-9_]*$/;

/** Reserved in a module, which Bun's transpiler does not say: the recipe would not load. */
const RESERVED = ['await', 'implements', 'interface', 'package', 'static', 'yield'];

/** `export const <name>` must parse: `new` or `class` do not. */
function isIdentifier(name: string): boolean {
  if (RESERVED.includes(name)) return false;
  try {
    new Bun.Transpiler({ loader: 'ts' }).transformSync(`export const ${name} = 1;`);
    return true;
  } catch {
    return false;
  }
}

function options(argv: readonly string[]): { name: string; dir: string } {
  const words: string[] = [];
  let dir: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--json') continue;
    if (a === '--dir') {
      dir = argv[++i];
      if (!dir || dir.startsWith('-'))
        throw usage('--dir needs a folder', 't3d new oil_drum --dir recipes');
    } else if (a.startsWith('-'))
      throw unknownWord('flag', a, ['--dir', '--json', '--help'], ['new', ...argv]);
    else words.push(a);
  }
  const wanted = words.join('_');
  if (wanted === '') throw usage('t3d new needs a name', 't3d new oil_drum');
  if (words.length > 1 || !SNAKE.test(wanted) || !isIdentifier(wanted)) {
    const snake = wanted
      .replaceAll(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '_')
      .replaceAll(/^[^a-z]+|_+$/g, '');
    const good = SNAKE.test(snake) && isIdentifier(snake) ? snake : `my_${snake || 'asset'}`;
    throw usage(
      `"${words.join(' ')}" cannot name an asset: it is a folder, a GLB node and a TypeScript name (snake_case)`,
      shellLine(['new', good, ...(dir ? ['--dir', dir] : [])]),
    );
  }
  // This repository keeps recipes in recipes/, a `t3d init` project in assets/ (ts23d/ for Unity).
  const found = ['recipes', 'assets', 'ts23d'].find((d) => existsSync(d));
  return { name: wanted, dir: dir ?? found ?? 'assets' };
}

export async function newRecipe(argv: readonly string[]): Promise<NewResult> {
  const { name, dir } = options(argv);
  const recipe = join(dir, name, `${name}.ts`);
  const exists = () =>
    usage(`${recipe} exists`, `build it: ${shellLine(['build', recipe])}, or pick another name`);
  if (existsSync(recipe)) throw exists();
  const created: string[] = [];
  const kept: string[] = [];
  const readme = join(dir, name, 'README.md');
  ((await writeNew(readme, dossier(name))) ? created : kept).push(readme);
  if (!(await writeNew(recipe, starter(name)))) throw exists(); // an editor made it meanwhile
  created.push(recipe);
  return { recipe, created, kept, next: shellLine(['build', recipe]) };
}

export async function newMain(argv: readonly string[], json: boolean): Promise<number> {
  const r = await newRecipe(argv);
  if (json) envelope(true, r);
  else {
    for (const f of r.created) console.log(`  + ${f}`);
    for (const f of r.kept) console.log(`  = ${f} (exists, left as is)`);
    console.log(`next: ${r.next}   (QA PASS as it is; then fill README.md and reshape it)`);
  }
  return 0;
}
