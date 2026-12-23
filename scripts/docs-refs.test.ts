import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, closest, resolve } from './docs-refs.ts';
import { type DocFacts, docFacts, exportsOf } from './lib/docs-facts.ts';
import { codeOf, linksOf, slugsOf } from './lib/docs-markdown.ts';

const FILES: Record<string, string> = {
  'docs/idea/a_(b).md': '',
  'docs/idea/qa.md': '# QA\n## Every `gate`, in order\n## Twice\n## Twice\n',
  'src/index.ts': '',
};
const facts: DocFacts = {
  exists: (path) => path in FILES,
  headings: (path) => slugsOf(FILES[path] ?? ''),
  near: (path) => (path.endsWith('/index.ts') ? 'did you mean src/index.ts?' : undefined),
  scripts: new Set(['verify', 'shots', 'site:dev', 't3d']),
  steps: new Set(['lint', 'recipes']),
  commands: new Map([['shot', new Set(['--out', '--json'])]]),
  codes: new Set(['T3D_QA_GAPS', 'T3D_CONFIG']),
  exports: new Map([
    ['', new Set(['box', 'toGlb'])],
    ['testing', new Set(['assertClosed'])],
  ]),
  knows: (name) => ['box', 'toGlb', 'gearTooth'].includes(name),
};
const at = (text: string, file = 'docs/idea/dsl.md') => check({ file, text }, facts);

describe('docs-refs: a reference that no longer resolves', () => {
  it.each([
    ['a link to a missing page', '[x](gone.md)', 'docs/idea/gone.md does not exist'],
    ['a link to a missing heading', '[x](qa.md#gates)', 'docs/idea/qa.md has no heading #gates'],
    [
      'a GitHub link into this repository',
      '[x](https://github.com/developerz-ai/ts23d/blob/main/docs/gone.md)',
      'docs/gone.md does not exist',
    ],
    ['an HTML link', '<td><a href="gone.md">x</a></td>', 'docs/idea/gone.md does not exist'],
    [
      'an HTML image on a row of its own, single quotes',
      "<img\n  src='out/hero.png'\n>",
      'docs/idea/out/hero.png does not exist',
    ],
    ['a link target with brackets in it', '[x](gone_(old).md)', 'docs/idea/gone_(old).md does not'],
    ['a repository path', 'see `src/gone/index.ts`', 'src/gone/index.ts does not exist'],
    ['a package.json script', '`bun run shot`', 'no script "shot"'],
    ['a gate step', '`bun run verify --only lint,build`', '`verify --only build`: not a gate step'],
    ['a t3d command', '`t3d render x.ts`', '`t3d render`: no such command'],
    ['a flag', '```sh\nt3d shot a.ts --watch --json\n```', 'shot takes no --watch'],
    [
      'a flag after a shell continuation',
      '```sh\nbun run t3d shot a.ts \\\n  --watch\n```',
      'shot takes no --watch',
    ],
    ['a command nobody can run as written', '`t3d shot a.ts`', 'not on the PATH'],
    ['an error code', 'raises T3D_QA_HOLES', 'T3D_QA_HOLES is not a code'],
    ['a code family', '`T3D_HAIR_*`', 'T3D_HAIR_* is not a code'],
    ['a code family cut inside a word', '`T3D_CON_*`', 'T3D_CON_* is not a code'],
    [
      'an import',
      "```ts\nimport { box, assertClosed } from '@developerz.ai/ts23d';\n```",
      'does not export assertClosed',
    ],
    [
      'an entry point below an entry point',
      "```ts\nimport { box } from '@developerz.ai/ts23d/testing/missing';\n```",
      '@developerz.ai/ts23d/testing/missing is not an entry point',
    ],
    [
      'a default import',
      "```ts\nimport t3d from '@developerz.ai/ts23d';\n```",
      'has no default export',
    ],
    [
      'a default import beside a named one',
      "```ts\nimport t3d, { box } from '@developerz.ai/ts23d';\n```",
      'has no default export',
    ],
    ['a function', 'call `boxes(ctx)`', '`boxes` is nowhere in the code'],
  ])('%s', (_, text, message) => {
    const found = at(text);
    expect(found.map((v) => v.message).join('\n')).toContain(message);
    expect(found.every((v) => v.fix.length > 10)).toBe(true);
  });

  it('names its line, in prose and inside a block, and what to write instead', () => {
    const text =
      "one\n\n`src/gone/index.ts`\n\n```ts\n// two\nimport { assertClosed } from '@developerz.ai/ts23d';\n```";
    expect(at(text).map((v) => [v.line, v.fix])).toEqual([
      [3, 'did you mean src/index.ts?'],
      [7, 'import it from @developerz.ai/ts23d/testing'],
    ]);
  });
});

describe('docs-refs: what is left alone', () => {
  it.each([
    [
      'links that resolve',
      '[a](qa.md#every-gate-in-order) [b](qa.md#twice-1) [c](https://x.org/y.md)',
    ],
    ['a link quoted as code', '`[x](gone.md)`'],
    [
      'HTML that resolves, another site, HTML quoted as code',
      '<a href="qa.md#twice"><img src="https://x.org/a.png"></a> `<img src="gone.png">`',
    ],
    ['a target with brackets, a title', '[x](a_(b).md) [y](qa.md "QA") [z](<qa.md>)'],
    ['templates and ignored output', '`recipes/<name>/<name>.ts` `src/x.ts` `apps/site/dist/a.js`'],
    [
      'scripts and flags that exist',
      '`bun run site:dev` · `bun run verify --only lint` · `bun run t3d shot a.ts --json`',
    ],
    ['flags after --', '`bun run t3d shot a.ts -- --watch`'],
    ['the form without an install', '`bunx -p @developerz.ai/ts23d t3d shot a.ts`'],
    ['what the CLI prints, and prose', '`t3d shot: waiting …` when t3d shot runs'],
    ['a code family with members, an environment name', '`T3D_QA_*` `T3D_CONFIG` T3D_QA_<GATE>'],
    ['names the code has', '`toGlb(asset)` `gearTooth`'],
    ['a name the sentence says is not built', 'Not built: `variations(n)`.'],
  ])('%s', (_, text) => {
    expect(at(text)).toEqual([]);
  });

  it('a research page may name other software; the defect catalogue may quote a wrong command', () => {
    expect(at('`bmesh_ops(x)`', 'docs/research/blender.md')).toEqual([]);
    const quoted = '`t3d shot --watch` failed on `src/gone.ts`: T3D_QA_HOLES';
    expect(at(quoted, 'docs/architecture/defect-catalogue.md').map((v) => v.message)).toEqual([
      'T3D_QA_HOLES is not a code ts23d raises',
    ]);
  });
});

describe('docs-refs: reading', () => {
  it('markdown: spans, blocks, longer fences, links, repeated headings', () => {
    const text = 'a `b` [c](d)\n````md\n```ts\nx\n```\n````\n## A `B` & c\n';
    expect(codeOf(text)).toEqual([
      { code: 'b', line: 1, inline: true },
      { code: 'B', line: 7, inline: true },
      { code: '```ts\nx\n```', line: 3, inline: false },
    ]);
    expect(linksOf(text)).toEqual([{ target: 'd', line: 1 }]);
    expect([...slugsOf(text)]).toEqual(['a-b--c']);
  });

  it('a fence row with words after it does not close the block', () => {
    const text = '```md\n```ts\n[x](gone.md)\n```\n[y](qa.md)\n';
    expect(codeOf(text).map((c) => c.code)).toEqual(['```ts\n[x](gone.md)']);
    expect(linksOf(text)).toEqual([{ target: 'qa.md', line: 5 }]);
    expect(linksOf('```not a fence```\n[y](qa.md)')).toEqual([{ target: 'qa.md', line: 2 }]);
  });

  it.each([
    ['nested brackets', '[x](a_(b(c(d))).md)', ['a_(b(c(d))).md']],
    ['a link never closed is text', '[x](draft.md and so on', []],
    ['a title after the target', '[x](a.md "A page") [y](<b c.md>)', ['a.md', 'b c.md']],
    [
      'unquoted, and a tag over two rows',
      '<img src=a.png>\n<img src=\n"b.png">',
      ['a.png', 'b.png'],
    ],
    [
      'an HTML comment shows nothing',
      '<!-- <img src="old.png">\n[x](old.md) --> [y](a.md)',
      ['a.md'],
    ],
    ['a bracket inside a quoted attribute', '<a title="a > b" href="gone.md">x</a>', ['gone.md']],
    [
      'an attribute that quotes another',
      `<a title='a > b href="gone.md"' href="here.md">x</a>`,
      ['here.md'],
    ],
    ['a comparison is not a tag', 'a < b src=c.png and `<img src="d.png">`', []],
  ])('links: %s', (_, text, targets) => {
    expect(linksOf(text).map((l) => l.target)).toEqual(targets);
  });

  it('paths and suggestions', () => {
    expect(resolve('docs/idea/a.md', '../../src/x.ts')).toBe('src/x.ts');
    expect(resolve('docs/a.md', 'out/hero%20shot%231.png')).toBe('docs/out/hero shot#1.png');
    expect(resolve('docs/a.md', '100%.md')).toBe('docs/100%.md');
    expect(closest('assertClosd', ['box', 'assertClosed', 'assertFlush'])).toStartWith('assert');
  });

  it('exports: exactly what a barrel exports, aliases and types included', async () => {
    const dir = await mkdtemp(join(tmpdir(), 't3d-barrel-'));
    try {
      await Bun.write(
        join(dir, 'index.ts'),
        [
          "import { hidden } from './b.ts';",
          "export { inner as outer, type Shape } from './b.ts';",
          "export type { Only } from './b.ts';",
          "export * from './b.ts';",
          "export * as space from './b.ts';",
          'export const own = hidden; // export const commented = 1',
          'const kept = 1;',
        ].join('\n'),
      );
      await Bun.write(join(dir, 'b.ts'), 'export function starred() {}\nfunction local() {}\n');
      expect([...exportsOf(join(dir, 'index.ts'))].sort()).toEqual(
        ['Only', 'Shape', 'outer', 'own', 'space', 'starred'].sort(),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('exports: the barrel parse finds what importing the module finds', async () => {
    const real = Object.keys(await import('../src/index.ts'));
    const parsed = exportsOf('src/index.ts');
    expect(real.filter((name) => !parsed.has(name))).toEqual([]);
  });

  it('facts: flags from each command, steps, scripts t3d init writes, names outside src/', () => {
    const live = docFacts();
    expect(live.commands.get('build')?.has('--profile')).toBe(true);
    expect(live.commands.get('build')?.has('--no-such-flag')).toBe(false);
    expect(live.exports.get('')?.has('defineAsset')).toBe(true);
    expect(live.exports.get('testing')?.has('assertClosed')).toBe(true);
    expect(live.steps.has('conventions')).toBe(true);
    expect(live.codes.has('T3D_QA_GAPS') && !live.codes.has('T3D_QA')).toBe(true);
    expect(live.scripts.has('assets:watch')).toBe(true);
    expect(live.exists('src/**/index.ts') && !live.exists('src/**/no-such-file.ts')).toBe(true);
    expect(live.near('src/gone/boundaries.test.ts')).toBe(
      'did you mean scripts/boundaries.test.ts?',
    );
    expect(live.knows('hex_bolt') && !live.knows('noSuchName' + 'Anywhere')).toBe(true);
  });
});
