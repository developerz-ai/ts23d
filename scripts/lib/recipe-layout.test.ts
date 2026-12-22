// The recipes/ layout checks that keep a folder's stored pass honest.

import { expect, it } from 'bun:test';
import { readsFiles } from './recipe-layout.ts';

it('refuses recipe code and folder tests that read what the stored pass cannot see', () => {
  const text = "import { it } from 'bun:test';\nconst t = await Bun.file('README.md').text();\n";
  expect(readsFiles('recipes/t34/t34.test.ts', text)).toMatchObject([{ line: 2 }]);
  const fs = "import { existsSync } from 'node:fs';";
  for (const line of [fs, "Bun.spawnSync(['git'])", "expectImageClose(png, 'g.png')"])
    expect(readsFiles('recipes/t34/hull/x.test.ts', line)).toHaveLength(1);
  // A helper the test imports, in the folder or shared.
  expect(readsFiles('recipes/t34/helper.ts', fs)).toHaveLength(1);
  expect(readsFiles('recipes/_lib/helper.ts', fs)).toHaveLength(1);
});

it('leaves shared tests, comments and importing code alone', () => {
  expect(readsFiles('recipes/_lib/x.test.ts', "Bun.file('a')")).toEqual([]);
  expect(
    readsFiles('recipes/t34/t34.ts', "// see Bun.file('a')\nconst open = (r) => r;\nopen(1);"),
  ).toEqual([]);
  expect(readsFiles('recipes/t34/t34.test.ts', "import { t34 } from './t34.ts';")).toEqual([]);
});
