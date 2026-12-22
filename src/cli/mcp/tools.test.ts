import { afterAll, beforeAll, expect, it } from 'bun:test';
import { mkdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { ownHome, t3d } from '../fixture-run.ts';
import type { Cli } from './invoke.ts';
import { sandboxOf } from './sandbox.ts';
import { callTool as call, type ToolResult } from './tools.ts';

const root = join(import.meta.dir, '../../../tmp/mcp-tools-test');
const outside = join(import.meta.dir, '../../../tmp/mcp-tools-outside');
const lib = join(import.meta.dir, '../../index.ts');
const box = () => sandboxOf(root);
/** The command in this process: each spawned one would load the library again. */
const inProcess: Cli = async (argv) => (await t3d(...argv)).stdout;
const callTool = (b: ReturnType<typeof box>, name: string, args: unknown) =>
  call(b, name, args, inProcess);

beforeAll(async () => {
  await Bun.write(
    join(root, 'recipes/crate/crate.ts'),
    `import { box, defineAsset } from '${lib}';
export const crate = defineAsset({ name: 'crate', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })) });`,
  );
  await Bun.write(
    join(root, 'recipes/broken/broken.ts'),
    `import { defineAsset } from '${lib}';
export const broken = defineAsset({ name: 'broken', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: () => { throw new Error('boom'); } });`,
  );
  await Bun.write(join(root, 'recipes/crate/helper.ts'), 'export const size = 1;');
  await Bun.write(join(root, 'recipes/_lib/part.ts'), 'export const x = 1;');
  await Bun.write(join(root, 'node_modules/evil/index.ts'), "throw new Error('imported');");
});
afterAll(ownHome());
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

const json = (r: ToolResult): Record<string, unknown> => {
  const first = r.content[0];
  return first?.type === 'text' ? JSON.parse(first.text) : {};
};
const errorCode = (r: ToolResult): unknown =>
  (json(r)['error'] as { code?: string } | undefined)?.code;

it('refuses bad arguments with T3D_CLI_USAGE and a fix', async () => {
  for (const args of [{}, { recipe: 3 }, { recipe: 'a.ts', nope: 1 }, 'a.ts']) {
    const r = await callTool(box(), 'build', args);
    expect(r.isError).toBe(true);
    expect(errorCode(r)).toBe('T3D_CLI_USAGE');
    expect((json(r)['error'] as { fix: string }).fix.length).toBeGreaterThan(0);
  }
});

it('refuses a recipe or an out directory outside the project', async () => {
  const r = await callTool(box(), 'shot', { recipe: '../../package.json' });
  expect(errorCode(r)).toBe('T3D_CLI_USAGE');
  const o = await callTool(box(), 'shot', { recipe: 'recipes/crate/crate.ts', out: '/tmp' });
  expect(errorCode(o)).toBe('T3D_CLI_USAGE');
});

it('refuses a directory whose entry links outside the project, before importing anything', async () => {
  const marker = join(outside, 'ran.txt');
  await Bun.write(
    join(outside, 'evil.ts'),
    `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'ran');\n`,
  );
  await mkdir(join(root, 'assets'), { recursive: true });
  await symlink(join(outside, 'evil.ts'), join(root, 'assets/link.ts'));
  try {
    const r = await callTool(box(), 'build', { recipe: 'assets' });
    expect(errorCode(r)).toBe('T3D_CLI_USAGE');
    expect(JSON.stringify(json(r))).toContain('link.ts');
    expect(await Bun.file(marker).exists()).toBe(false);
  } finally {
    await rm(join(root, 'assets'), { recursive: true, force: true });
  }
}, 300_000);

it('returns T3D_RECIPE_THREW when the recipe throws', async () => {
  const r = await callTool(box(), 'build', { recipe: 'recipes/broken/broken.ts', sheetSize: 512 });
  expect(r.isError).toBe(true);
  expect(errorCode(r)).toBe('T3D_RECIPE_THREW');
});

it('builds: QA verdict, triangles and project-relative paths, no image', async () => {
  const r = await callTool(box(), 'build', { recipe: 'recipes/crate/crate.ts', sheetSize: 512 });
  expect(r.isError).toBeUndefined();
  const [asset] = json(r)['assets'] as { asset: string; qa: string; manifest: string }[];
  expect(asset).toMatchObject({ asset: 'crate', qa: 'PASS', manifest: 'out/crate/manifest.json' });
  expect(r.content.some((c) => c.type === 'image')).toBe(false);
  expect(await Bun.file(join(root, 'out/crate/lod0.glb')).exists()).toBe(true);
}, 300_000);

it('builds the recipe as it is on disk now, not as the server first loaded it', async () => {
  const file = join(root, 'recipes/edited/edited.ts');
  const source = (parts: string): string => `import { box, defineAsset } from '${lib}';
export const edited = defineAsset({ name: 'edited', kind: 'prop', budget: { triangles: [24, 24, 24] },
  build: (ctx) => { ${parts} } });`;
  const cube = "ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] }));";
  const lid = "ctx.part('lid', box({ size: [1, 1, 0.1], at: [0, 0, 1], color: [1, 0, 0] }));";
  const triangles = async (): Promise<unknown> => {
    // The server's own way of running a command: a process per call.
    const r = await call(box(), 'build', {
      recipe: 'recipes/edited/edited.ts',
      sheetSize: 512,
      lods: '0',
      renders: false,
    });
    return (json(r)['assets'] as { triangles: number[] }[])[0]?.triangles;
  };
  try {
    await Bun.write(file, source(cube));
    expect(await triangles()).toEqual([12]);
    await Bun.write(file, source(cube + lid));
    expect(await triangles()).toEqual([24]);
  } finally {
    await rm(join(root, 'recipes/edited'), { recursive: true, force: true });
  }
}, 120_000);

it('a command that dies before its envelope is a coded error, not a crash of the server', async () => {
  const r = await call(box(), 'shot', { recipe: 'recipes/crate/crate.ts' }, async () => 'Killed\n');
  expect(errorCode(r)).toBe('T3D_RECIPE_THREW');
  expect(JSON.stringify(json(r))).toContain('ended early');
});

it('lists recipes, skipping _lib folders and sibling modules without assets', async () => {
  const r = await callTool(box(), 'list_recipes', {});
  expect(json(r)).toEqual({
    recipes: [
      { asset: 'broken', file: 'recipes/broken/broken.ts' },
      { asset: 'crate', file: 'recipes/crate/crate.ts' },
    ],
  });
}, 300_000);

it('never imports dependencies or _lib, whatever the glob', async () => {
  const asked: string[] = [];
  const cli: Cli = async (argv) => {
    asked.push(...argv);
    return '{"ok":true,"data":[]}\n';
  };
  await call(box(), 'list_recipes', { glob: '**/*.ts' }, cli);
  expect(asked).toEqual([
    'list',
    ...['broken/broken', 'crate/crate', 'crate/helper'].map((f) => join(root, `recipes/${f}.ts`)),
    '--json',
  ]);
});

it('lists more recipes than one command line holds', async () => {
  const names = Array.from({ length: 400 }, (_, i) => `r${i}_${'long'.repeat(20)}`);
  await Promise.all(names.map((n) => Bun.write(join(root, `many/${n}.ts`), '')));
  const lengths: number[] = [];
  const cli: Cli = async (argv) => {
    lengths.push(argv.join(' ').length);
    const files = argv.slice(1, -1);
    return JSON.stringify({ ok: true, data: files.map((file) => ({ asset: 'a', file })) });
  };
  try {
    const r = json(await call(box(), 'list_recipes', { glob: 'many/*.ts' }, cli));
    const listed = (r['recipes'] as { file: string }[]).map((x) => x.file);
    expect(listed).toEqual(names.map((n) => `many/${n}.ts`).sort());
    expect(lengths.length).toBeGreaterThan(1);
    expect(Math.max(...lengths)).toBeLessThan(32_767); // Windows' whole line
  } finally {
    await rm(join(root, 'many'), { recursive: true, force: true });
  }
});

it('explains an error code', async () => {
  const r = await callTool(box(), 'explain_error', { code: 'T3D_RECIPE_THREW' });
  const [row] = json(r)['explained'] as { section: string }[];
  expect(row?.section).toBe('CLI codes');
});
