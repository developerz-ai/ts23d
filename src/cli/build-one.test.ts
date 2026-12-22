import { expect, it } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { box, compile, cylinder, defineAsset, defineMaterial, readGlbChunks } from '../index.ts';
import { parseArgs } from './args.ts';
import { buildOne, qaOf, startBuild } from './build-one.ts';
import { stoppedAfter } from './fixture-stopped.ts';
import { drawLooks } from './looks.ts';
import { runSheets } from './run-sheets.ts';

/** LOD2 with more segments than LOD0: per-LOD gates pass, the chain does not. */
const inverted = defineAsset({
  name: 'inverted',
  kind: 'prop',
  budget: { triangles: [2000, 2000, 2000], draws: 1 },
  build: (ctx) =>
    ctx.part(
      'drum',
      cylinder({ radius: 0.3, length: 1, segments: ctx.pick([8, 32, 128]), color: [1, 1, 1] }),
    ),
});
const lods = ([0, 1, 2] as const).map((lod) => compile(inverted, { lod }));

it('fails a LOD chain whose triangles grow, with lod-triangles findings', () => {
  const found = qaOf(inverted, lods);
  expect(found.filter((f) => f.gate === 'lod-triangles').map((f) => f.code)).toEqual([
    'T3D_QA_LOD_TRIANGLES',
    'T3D_QA_LOD_TRIANGLES',
  ]);
  // One LOD alone has no chain to check.
  expect(qaOf(inverted, lods.slice(0, 1)).some((f) => f.gate === 'lod-triangles')).toBe(false);
});

it('fails budget.draws when a LOD needs more draw calls, after the chain findings', () => {
  expect(qaOf(inverted, lods).some((f) => f.gate === 'draw-calls')).toBe(false);
  const two = defineAsset({
    name: 'two',
    kind: 'prop',
    budget: { triangles: [2000, 2000, 2000], draws: 1 },
    build(ctx) {
      ctx.group('lid', { motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 } });
      ctx.part('base', cylinder({ radius: 0.3, length: 1, segments: 8, color: [1, 1, 1] }));
      ctx.part(
        'cap',
        cylinder({ radius: 0.3, length: 0.1, segments: 8, at: [0, 0, 1], color: [1, 1, 1] }),
        { parent: 'lid' },
      );
    },
  });
  const found = qaOf(two, [compile(two, { lod: 0 })]);
  expect(found.at(-1)).toEqual({
    gate: 'draw-calls',
    code: 'T3D_QA_DRAW_CALLS',
    message: 'LOD0 needs 2 draw calls, budget.draws is 1',
    fix: 'give parts that move together one pivot (ctx.group) and share paint slots, so the export merges them; or raise budget.draws',
  });
});

it('lists no clips in the manifest when --no-animations writes GLBs without any', async () => {
  const spinner = defineAsset({
    name: 'spinner',
    kind: 'prop',
    budget: { triangles: [2000, 2000, 2000] },
    build(ctx) {
      ctx.group('rotor', { motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 } });
      ctx.part('blade', cylinder({ radius: 0.3, length: 0.1, segments: 8, color: [1, 1, 1] }), {
        parent: 'rotor',
      });
    },
  });
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  try {
    const build = (flags: string[]) =>
      buildOne(
        spinner,
        parseArgs(['build', 'spinner.ts', '--no-shot', '--lods', '0', '--out', out, ...flags]),
      );
    expect((await build([])).clips?.map((c) => c.name)).toEqual(['run']);
    const still = await build(['--no-animations']);
    const glb = new Uint8Array(await Bun.file(join(out, 'spinner', 'lod0.glb')).arrayBuffer());
    expect(readGlbChunks(glb).json['animations']).toBeUndefined();
    expect(still.clips).toBeUndefined();
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

it('draws the hero LOD0 and the far LOD2 whatever --lods builds (D559)', async () => {
  // A red top block only at LOD0: a sheet drawn from the wrong LOD loses or gains it.
  const lodpick = defineAsset({
    name: 'lodpick',
    kind: 'prop',
    budget: { triangles: [2000, 2000, 2000] },
    build(ctx) {
      ctx.part('base', box({ size: [1, 1, 1], at: [0, 0, 0.5], color: [0.5, 0.5, 0.5] }));
      if (ctx.lod === 0)
        ctx.part('top', box({ size: [0.5, 0.5, 0.5], at: [0, 0, 1.25], color: [0.8, 0.2, 0.2] }));
    },
  });
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  try {
    const shot = async (picked: string): Promise<Uint8Array[]> => {
      const dir = join(out, picked);
      await buildOne(lodpick, parseArgs(['shot', 'lodpick.ts', '--lods', picked, '--out', dir]));
      return Promise.all(
        ['thumb.png', 'sheet.png'].map(
          async (f) => new Uint8Array(await Bun.file(join(dir, 'lodpick', f)).arrayBuffer()),
        ),
      );
    };
    const all = await shot('0,1,2');
    expect(await shot('1')).toEqual(all);
    expect(await shot('0')).toEqual(all);
    // `build` (shots on by default) draws the hero from LOD0 too, whatever --lods builds.
    const hero = async (picked: string): Promise<Uint8Array> => {
      const dir = join(out, `build-${picked}`);
      // Small images: which LOD is drawn is the question, not how it looks.
      const small = ['--size', '160x90', '--sheet-size', '512'];
      await buildOne(
        lodpick,
        parseArgs(['build', 'lodpick.ts', '--lods', picked, '--out', dir, ...small]),
      );
      return new Uint8Array(await Bun.file(join(dir, 'lodpick', 'hero.png')).arrayBuffer());
    };
    expect(await hero('1')).toEqual(await hero('0,1,2'));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 60_000);

it('a build stopped before its end changes nothing: no new LOD beside an old manifest', async () => {
  const block = (height: number) =>
    defineAsset({
      name: 'block',
      kind: 'prop',
      budget: { triangles: [12, 12, 12] },
      build: (ctx) => ctx.part('body', box({ size: [1, 1, height], color: [1, 1, 1] })),
    });
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  const args = parseArgs(['build', 'block.ts', '--no-shot', '--sheet', 'none', '--out', out]);
  const seen = async (): Promise<Record<string, string>> => {
    const files = (await readdir(join(out, 'block'))).sort();
    const hash = async (f: string) => Bun.hash(await Bun.file(join(out, 'block', f)).bytes());
    return Object.fromEntries(
      await Promise.all(files.map(async (f) => [f, (await hash(f)).toString(16)] as const)),
    );
  };
  try {
    await buildOne(block(1), args);
    const whole = await seen();
    // Where `--watch` ends a build on a save, or its images fail.
    const { promise, reject } = Promise.withResolvers<undefined>();
    const rest = await startBuild(block(2), args, undefined, { looks: promise });
    const ended = rest();
    await Bun.sleep(20);
    expect(await seen()).toEqual(whole);
    reject(new RangeError('stopped'));
    await expect(ended).rejects.toThrow('stopped');
    expect(await seen()).toEqual(whole);
    // Everything is drafted, and one file cannot be put in place: none is.
    const manifest = join(out, 'block/manifest.json');
    const text = await Bun.file(manifest).text();
    await rm(manifest);
    await mkdir(manifest);
    await expect(buildOne(block(2), args)).rejects.toThrow('manifest.json');
    await rm(manifest, { recursive: true });
    await Bun.write(manifest, text);
    expect(await seen()).toEqual(whole);
    // Killed after the first rename: new LOD0, old LOD1. No manifest is there to vouch for that.
    await stoppedAfter('lod0.glb', () => buildOne(block(2), args));
    const mixed = await seen();
    expect(mixed['lod0.glb']).not.toBe(whole['lod0.glb'] ?? '');
    expect(mixed['lod1.glb']).toBe(whole['lod1.glb'] ?? '');
    expect(Object.keys(mixed)).not.toContain('manifest.json');
    for (const f of await readdir(join(out, 'block')))
      if (f.startsWith('.')) await rm(join(out, 'block', f)); // its drafts
    await buildOne(block(2), args);
    expect(Object.keys(await seen())).toEqual(Object.keys(whole));
    expect(await seen()).not.toEqual(whole);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

it('the hero is the same with and without helpers, for a material the built LODs do not use', async () => {
  const strip = defineMaterial({ id: 'build_one_near', roughness: 0.2, row: 11 });
  const near = defineAsset({
    name: 'near',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) =>
      ctx.part(
        'body',
        box({ size: [1, 1, 1], color: [0.7, 0.3, 0.2], strip: ctx.lod === 0 ? strip : 'oak' }),
      ),
  });
  const args = parseArgs(
    'build near.ts --lods 1 --size 160x90 --sheet-size 512 --sheet embed'.split(' '),
  );
  const lods = [compile(near, { lod: 1 })];
  const { painted } = await runSheets(args).bind('unused', lods);
  // A helper has neither the compiled LODs nor their sheet.
  expect(drawLooks(near, args, lods, painted)).toEqual(drawLooks(near, args));
}, 60_000);
