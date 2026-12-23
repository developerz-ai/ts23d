// The content key decides whether a recipe is checked at all, so its failure cases come first: every
// edit that can move a byte must move the key.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codeHash, dataHashes, unitKey } from './unit-key.ts';

let root = '';
const write = (file: string, text: string): Promise<number> => Bun.write(join(root, file), text);
const key = (): Promise<string> => codeHash('recipes/cart/cart.ts', root);

const FILES: Readonly<Record<string, string>> = {
  'package.json': '{ "sideEffects": false }',
  'src/index.ts': "export * from './wheel.ts';\nexport * from './sail.ts';\n",
  'src/wheel.ts': 'const R = 0.5;\nexport const wheel = () => R * 2;\n',
  'src/sail.ts': 'export const sail = () => 7;\n',
  'recipes/_lib/register.ts': "(globalThis as { reg?: string[] }).reg = ['oak'];\n",
  'recipes/cart/cart.ts':
    "import { wheel } from '../../src/index.ts';\nimport '../_lib/register.ts';\nexport const cart = { size: 1.25, wheel: wheel() };\n",
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ts23d-unit-key-'));
});
afterAll(() => rm(root, { recursive: true, force: true }));
beforeEach(async () => {
  for (const [f, text] of Object.entries(FILES)) await write(f, text);
});

describe('codeHash moves with every edit that can change the output', () => {
  const edits: readonly (readonly [string, string, string])[] = [
    ['a number in the recipe', 'recipes/cart/cart.ts', '1.26'],
    ['a private constant behind a barrel', 'src/wheel.ts', '0.75'],
    ['a module imported only for its side effect', 'recipes/_lib/register.ts', "'pine'"],
  ];
  it.each(edits)('%s', async (_what, file, to) => {
    const before = await key();
    const text = FILES[file] ?? '';
    const edited = text.replace(/0\.5|1\.25|'oak'/, to);
    expect(edited).not.toBe(text);
    await write(file, edited);
    expect(await key()).not.toBe(before);
  });
});

it('a recipe and its tests are one bundle: an edit to either moves the hash, a comment does not', async () => {
  const both = (): Promise<string> =>
    codeHash(['recipes/cart/cart.ts', 'recipes/cart/cart.test.ts'], root);
  const test = "import { sail } from '../../src/index.ts';\nconsole.log(sail());\n";
  await write('recipes/cart/cart.test.ts', test);
  const before = await both();
  expect(await key()).not.toBe(before);
  for (const [file, text] of [
    ['recipes/cart/cart.test.ts', test.replace('sail());', 'sail() + 1);')],
    ['recipes/cart/cart.ts', (FILES['recipes/cart/cart.ts'] ?? '').replace('1.25', '1.26')],
    ['src/sail.ts', 'export const sail = () => 8;\n'], // only the test reaches it
  ] as const) {
    const was = await Bun.file(join(root, file)).text();
    await write(file, text);
    expect([file, (await both()) === before]).toEqual([file, false]);
    await write(file, `// why\n${was}`);
    expect([file, (await both()) === before]).toEqual([file, true]);
  }
});

describe('codeHash holds through edits that cannot', () => {
  it('a comment, a type, and a module the recipe never reaches', async () => {
    const before = await key();
    await write('src/wheel.ts', `// why\n${FILES['src/wheel.ts']}export type Rim = 'wood';\n`);
    await write('src/sail.ts', 'export const sail = () => 8;\n');
    expect(await key()).toBe(before);
  });

  it('throws naming the entry when the code does not bundle', async () => {
    await write('src/wheel.ts', 'export const wheel = (');
    expect(key()).rejects.toThrow(/recipes\/cart\/cart\.ts does not bundle[\s\S]*fix:/);
  });
});

describe('the folder and the caller are part of the key', () => {
  it('data files count, code and machine-local model outputs do not', async () => {
    const dir = 'recipes/cart';
    await write(`${dir}/README.md`, 'a cart');
    await mkdir(join(root, dir, 'neural', 'k'), { recursive: true });
    const before = await dataHashes(dir, root);
    expect(before).toHaveLength(1);
    await write(`${dir}/neural/k/local-0.glb`, 'only here');
    await write(`${dir}/.out-tmp-1/a.png`, 'half a render');
    // What a killed run leaves (src/cli/neural-lock.ts, out-lock.ts).
    await write(`${dir}/neural/.t3d-0123456789abcdef.lock`, '');
    await write(`${dir}/out/a/.t3d.lock`, '');
    await write(`${dir}/out/a/.t3d-sheet.png.4711-Ab12Cd/sheet.png`, 'half');
    await write(`${dir}/neural/.t3d-k.4711-Ab12Cd/k/record.json`, '{');
    expect(await dataHashes(dir, root)).toEqual(before);
    await write(`${dir}/out/.stray`, 'hidden');
    await write(`${dir}/out/a/x.test.ts`, 'not code');
    await write(`${dir}/out/a/.out-stray.ts`, 'nor a temp dir');
    expect(await dataHashes(dir, root)).toHaveLength(4);
    await rm(join(root, dir, 'out'), { recursive: true });
    await write(`${dir}/README.md`, 'a cart!');
    expect(await dataHashes(dir, root)).not.toEqual(before);
  });

  it('code, data and extra are told apart', () => {
    const keys = [
      unitKey({ code: ['a'], data: ['b'] }),
      unitKey({ code: ['b'], data: ['a'] }),
      unitKey({ code: ['a', 'b'], data: [] }),
      unitKey({ code: ['a'], data: ['b'], extra: ['c'] }),
    ];
    expect(new Set(keys).size).toBe(4);
  });
});
