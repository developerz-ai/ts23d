// The recipes/ layout checks that keep a folder's stored pass honest.

import { expect, it } from 'bun:test';
import { readingTests } from './recipe-layout.ts';

it('refuses a folder test that reads a file: its stored pass would not notice the file change', () => {
  const text = "import { it } from 'bun:test';\nconst t = await Bun.file('README.md').text();\n";
  expect(readingTests('recipes/t34/t34.test.ts', text)).toMatchObject([{ line: 2 }]);
  expect(readingTests('recipes/t34/hull/x.test.ts', "readFileSync('a')")).toHaveLength(1);
});

it('leaves shared tests, recipe code and importing tests alone', () => {
  expect(readingTests('recipes/_lib/x.test.ts', "Bun.file('a')")).toEqual([]);
  expect(readingTests('recipes/t34/t34.ts', "Bun.file('a')")).toEqual([]);
  expect(readingTests('recipes/t34/t34.test.ts', "import { t34 } from './t34.ts';")).toEqual([]);
});
