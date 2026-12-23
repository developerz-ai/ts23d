// Links on the package's pages: what leads out of the package goes to GitHub at the release's tag,
// everything else on the page stays as it was typed.

import { describe, expect, it } from 'bun:test';
import { deadLinks, isPage, mendLinks, places } from './pack-links.ts';

const SHIPPED = places(['README.md', 'docs/qa.md', 'recipes/t34/t34.ts', 'recipes/t34/README.md']);
const TRACKED = places([
  'README.md',
  'CONTRIBUTING.md',
  'docs/qa.md',
  'docs/plans/one.md',
  'recipes/t34/t34.ts',
  'recipes/t34/README.md',
  'recipes/t34/out/t34/hero.png',
  'recipes/t34/out/t34/manifest.json',
  'recipes/t34/out/hero shot.png',
  'recipes/t34/out/hero#1.png',
  'recipes/t34/out/hero) (2).png',
  "recipes/t34/out/hero's.png",
  'recipes/t34/out/icons.svg/a.svg',
]);
const SOURCE = { repo: 'o/r', tag: 'v1.2.3' };
const FILE = 'recipes/t34/README.md';
const mend = (text: string, file = FILE) => mendLinks({ file, text }, SHIPPED, TRACKED, SOURCE);

const RAW = 'https://raw.githubusercontent.com/o/r/v1.2.3';
const BLOB = 'https://github.com/o/r/blob/v1.2.3';

describe('a link to what the package leaves out', () => {
  for (const [what, before, after] of [
    ['a render', '![hero](out/t34/hero.png)', `![hero](${RAW}/recipes/t34/out/t34/hero.png)`],
    ['a page', '[c](../../CONTRIBUTING.md)', `[c](${BLOB}/CONTRIBUTING.md)`],
    ['a heading', '[p](../../docs/plans/one.md#why "t")', `[p](${BLOB}/docs/plans/one.md#why "t")`],
    [
      'a folder',
      '[out](out/t34/)',
      '[out](https://github.com/o/r/tree/v1.2.3/recipes/t34/out/t34)',
    ],
    [
      'a folder with the name of an image',
      '[icons](out/icons.svg/)',
      '[icons](https://github.com/o/r/tree/v1.2.3/recipes/t34/out/icons.svg)',
    ],
    [
      'an image that is itself a link',
      '[![h](out/t34/hero.png)](out/t34/manifest.json)',
      `[![h](${RAW}/recipes/t34/out/t34/hero.png)](${BLOB}/recipes/t34/out/t34/manifest.json)`,
    ],
    [
      'HTML, quoted or not',
      `<a href="../../CONTRIBUTING.md"><img alt='a' src=out/t34/hero.png></a>`,
      `<a href="${BLOB}/CONTRIBUTING.md"><img alt='a' src=${RAW}/recipes/t34/out/t34/hero.png></a>`,
    ],
    [
      'an address, never the words of a tooltip',
      '<img title="![h](out/t34/hero.png) and [1]: x" src="out/t34/hero.png"> [c](<../../CONTRIBUTING.md>)',
      `<img title="![h](out/t34/hero.png) and [1]: x" src="${RAW}/recipes/t34/out/t34/hero.png"> [c](<${BLOB}/CONTRIBUTING.md>)`,
    ],
    [
      'a name with brackets in it',
      '![h](out/hero%29%20%282%29.png)',
      `![h](${RAW}/recipes/t34/out/hero%29%20%282%29.png)`,
    ],
    [
      'a name with an apostrophe in it',
      "<img src='out/hero%27s.png'>",
      `<img src='${RAW}/recipes/t34/out/hero%27s.png'>`,
    ],
    [
      'a name with a hash in it',
      '![h](out/hero%231.png)',
      `![h](${RAW}/recipes/t34/out/hero%231.png)`,
    ],
    ['angle brackets', '[c](<../../CONTRIBUTING.md>)', `[c](<${BLOB}/CONTRIBUTING.md>)`],
    [
      'a reference in angle brackets',
      '[c][1]\n\n[1]: <out/hero shot.png>',
      `[c][1]\n\n[1]: <${RAW}/recipes/t34/out/hero%20shot.png>`,
    ],
    [
      'a reference',
      '[c][1]\n\n[1]: ../../CONTRIBUTING.md',
      `[c][1]\n\n[1]: ${BLOB}/CONTRIBUTING.md`,
    ],
  ] as const)
    it(`${what} becomes GitHub's address at the tag`, () => {
      expect(mend(before)).toEqual({ text: after, lost: [] });
    });

  it('several on one page, code and prose between them: only the targets change', () => {
    const page = (c: string, h: string): string =>
      `# é\n[c](${c})\n\`\`\`md\n[c](../../CONTRIBUTING.md)\n\`\`\`\n\`[x](out/t34)\` [c](${c}) ![h](${h})\n`;
    expect(mend(page('../../CONTRIBUTING.md', 'out/t34/hero.png')).text).toBe(
      page(`${BLOB}/CONTRIBUTING.md`, `${RAW}/recipes/t34/out/t34/hero.png`),
    );
  });

  it('is counted as dead, with its place, until it is mended', () => {
    const page = { file: FILE, text: 'a\n\n[c](../../CONTRIBUTING.md) [ok](t34.ts)' };
    expect(deadLinks([page], SHIPPED)).toEqual([
      { file: FILE, line: 3, target: '../../CONTRIBUTING.md', to: 'CONTRIBUTING.md' },
    ]);
    expect(deadLinks([{ ...page, text: mend(page.text).text }], SHIPPED)).toEqual([]);
  });

  it('is lost when the repository does not hold it either, and stays as it was', () => {
    const text = '[gone](../../docs/gone.md)';
    expect(mend(text)).toEqual({
      text,
      lost: [{ file: FILE, line: 1, target: '../../docs/gone.md', to: 'docs/gone.md' }],
    });
  });
});

it('leaves alone a shipped file or folder, an anchor, another site and a mail address', () => {
  const text = [
    '[qa](../../docs/qa.md#gates)',
    '[docs](../../docs/)',
    '[root](../..)',
    '[here](#top)',
    '[site](https://example.com/out/hero.png)',
    '[any](//example.com/x.png)',
    '[mail](mailto:a@example.com)',
    '<!-- [c](../../CONTRIBUTING.md) -->',
  ].join('\n');
  expect(mend(text)).toEqual({ text, lost: [] });
});

it('the pages are the markdown files and llms.txt', () => {
  expect(['docs/qa.md', 'llms.txt', 'LICENSE', 'recipes/t34/t34.ts'].filter(isPage)).toEqual([
    'docs/qa.md',
    'llms.txt',
  ]);
});
