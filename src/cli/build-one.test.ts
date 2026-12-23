import { expect, it, spyOn } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { box, compile, cylinder, defineAsset, defineMaterial, readGlbChunks } from '../index.ts';
import { parseArgs } from './args.ts';
import { buildOne, qaOf, startBuild } from './build-one.ts';
import { drawLooks, type Look } from './looks.ts';
import { withOutLock } from './out-lock.ts';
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
}, 300_000);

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
  await runSheets(args).bind('unused', lods); // their sheet, without the strip, is painted by now
  // A helper has neither the compiled LODs nor their sheet.
  expect(drawLooks(near, args, lods)).toEqual(drawLooks(near, args));
}, 300_000);

it('a first build shows its images before the trim sheet; a rebuild shows everything at once', async () => {
  const cube = (height: number) =>
    defineAsset({
      name: 'cube',
      kind: 'prop',
      budget: { triangles: [12, 12, 12] },
      build: (ctx) => ctx.part('body', box({ size: [1, 1, height], color: [1, 1, 1] })),
    });
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  const args = parseArgs(
    `build cube.ts --size 96x54 --sheet-size 512 --lods 0 --out ${out}`.split(' '),
  );
  /** The asset's files when its sheet is asked for. */
  const atSheet = async (height: number): Promise<string[]> => {
    let there: string[] = [];
    const sheets = runSheets(args);
    await buildOne(cube(height), args, {
      async bind(dir, lods) {
        there = (await readdir(dir)).sort();
        return sheets.bind(dir, lods);
      },
    });
    return there;
  };
  const hero = () => Bun.file(join(out, 'cube/hero.png')).bytes();
  try {
    expect(await atSheet(1)).toEqual(['hero.png', 'sheet.png', 'thumb.png']);
    const before = await hero();
    const { promise, reject } = Promise.withResolvers<undefined>();
    const rest = await startBuild(cube(2), args, runSheets(args), { findings: promise });
    expect(await hero()).toEqual(before); // still the picture of the GLBs that are there
    const ended = rest();
    reject(new RangeError('stopped'));
    await expect(ended).rejects.toThrow('stopped');
    expect(await hero()).toEqual(before);
    expect((await atSheet(2)).length).toBeGreaterThan(3);
    expect(await hero()).not.toEqual(before);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 300_000);

it('the images of a first build do not wait for the sheet, whose painter holds the lock of --out', async () => {
  const cube = defineAsset({
    name: 'cube',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })),
  });
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  const args = parseArgs(`build cube.ts --sheet-size 512 --lods 0 --out ${out}`.split(' '));
  const helper = Promise.withResolvers<Look[]>();
  let early = false;
  const hero = Bun.file(join(out, 'cube/hero.png'));
  const sheets = runSheets(args);
  try {
    const rest = await startBuild(
      cube,
      args,
      {
        async bind(dir, lods) {
          await withOutLock(out, async () => {
            helper.resolve([{ key: 'hero', file: 'hero.png', png: new Uint8Array([1]) }]);
            // Written while this lock is held, or never: then half a minute ends the wait, and the lock.
            for (let n = 0; n < 6000 && !early; n++) {
              await Bun.sleep(5);
              early = await hero.exists();
            }
          });
          return sheets.bind(dir, lods);
        },
      },
      { looks: helper.promise },
    );
    expect(early).toBe(true);
    await rest();
    expect((await readdir(join(out, 'cube'))).filter((f) => f.startsWith('.'))).toEqual([]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 300_000);

it('prints once what the exporter warns about: a name Godot would turn into something else', async () => {
  const asset = defineAsset({
    name: 'trolley',
    kind: 'prop',
    budget: { triangles: [100, 100, 100] },
    build(ctx) {
      ctx.part(
        'front_wheel',
        cylinder({ radius: 0.3, length: 0.1, segments: 8, color: [1, 1, 1] }),
        { motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 } },
      );
    },
  });
  const said: string[] = [];
  const print = spyOn(console, 'error').mockImplementation((s: string) => void said.push(s));
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  const flags = ['--no-shot', '--lods', '0,1', '--sheet', 'none', '--out', out];
  try {
    await buildOne(asset, parseArgs(['build', 't.ts', ...flags]));
    expect(said).toEqual([]);
    await buildOne(asset, parseArgs(['build', 't.ts', ...flags, '--profile', 'godot']));
  } finally {
    print.mockRestore();
    await rm(out, { recursive: true, force: true });
  }
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(/^! trolley {2}T3D_\w+: .*front_wheel.*\n {2}fix: /);
});

it('says when the keys of a clip read like places, and builds: the keys alone cannot prove it', async () => {
  const still = {
    path: 'translation',
    times: new Float32Array([0, 1]),
    values: new Float32Array([0, 0, 2.4, 0, 0, 2.4]),
  } as const;
  const walker = defineAsset({
    name: 'walker',
    kind: 'prop',
    budget: { triangles: [100, 100, 100] },
    clips: [{ name: 'stand', seconds: 1, loop: false, tracks: [{ part: 'hull', ...still }] }],
    build(ctx) {
      ctx.part('leg', box({ size: [0.2, 0.2, 2.4], color: [1, 1, 1] }));
      ctx.group('hull', { at: [0, 0, 2.4] });
      ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] }), { parent: 'hull' });
    },
  });
  const said: string[] = [];
  const print = spyOn(console, 'error').mockImplementation((s: string) => void said.push(s));
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  const flags = ['--no-shot', '--lods', '0,1', '--sheet', 'none', '--out', out];
  try {
    await buildOne(walker, parseArgs(['build', 't.ts', ...flags]));
  } finally {
    print.mockRestore();
    await rm(out, { recursive: true, force: true });
  }
  expect(said.filter((s) => s.includes('T3D_QA_CLIP_OFFSETS'))).toHaveLength(1);
});
