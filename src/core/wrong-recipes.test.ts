// Mistakes a coding agent makes in build(), each refused at the call that makes it, with the word
// to change in the message. Every row was accepted silently or died as a raw TypeError before.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset } from './asset.ts';
import type { Asset } from './definition.ts';
import { MeshBuilder, merge, translate } from './mesh.ts';
import { place } from './transform.ts';
import { type LooseContext, said, tile, wrong } from './wrong-fixtures.ts';

type Row = readonly [string, (ctx: LooseContext) => unknown, RegExp];
const spin = { kind: 'spin', axis: [0, 0, 1], rps: 1 };
const house = defineAsset({
  name: 'house',
  kind: 'building',
  budget: { triangles: [100, 50, 10] },
  build: (ctx) => ctx.part('roof', tile()),
});
const refuses = (rows: readonly Row[]): void => {
  for (const [name, build, message] of rows)
    it(name, () => {
      expect(wrong(build)).toMatch(message);
    });
};

describe('ctx.part refuses', () => {
  const part =
    (options: unknown, mesh: unknown = tile()) =>
    (ctx: LooseContext) =>
      ctx.part('a', mesh, options);
  refuses([
    ['another word for at', part({ position: [0, 0, 1] }), /'position' \(did you mean 'at'\?\)/],
    ['a rotation', part({ rotation: [0, 0, 1] }), /no option 'rotation' \| .*yaw \(radians\)/],
    ['a misspelt option', part({ collidor: 'box' }), /did you mean 'collider'/],
    ['an option in another case', part({ clearof: ['b'] }), /did you mean 'clearOf'/],
    ['at as {x, y, z}', part({ at: { x: 0, y: 0, z: 1 } }), /write an array: \[0, 0, 1\]/],
    ['at as text', part({ at: ['0', '0', '1'] }), /drop the quotes: \[0, 0, 1\]/],
    ['at with a NaN', part({ at: [0, Number.NaN, 0] }), /at is \[0, NaN, 0\]/],
    ['options that are the point', part([0, 0, 1]), /pass one object: ctx\.part/],
    ['a surface that is a material', part({ surface: 'metal' }), /use one of: 'opaque', 'cutout'/],
    ['an unknown collider', part({ collider: 'cube' }), /collider is 'cube'/],
    ['an unknown connection', part({ connect: { as: 'glued' } }), /connect\.as is 'glued'/],
    ['itself as parent', part({ parent: 'a' }), /has itself for its parent/],
    ['a glob in clearOf', part({ clearOf: ['link_*'] }), /whole part names, not globs/],
    ['a wall without thickness', part({ shell: 0 }), /^T3D_PHYSICS_INVALID.*shell is 0/],
    ['a negative density', part({ density: -1 }), /^T3D_PHYSICS_INVALID.*density is -1/],
    [
      'no mesh',
      (ctx) => ctx.part('a', undefined),
      /undefined instead of a mesh \| .*ctx\.group\('a'\)/,
    ],
    ['the options where the mesh goes', part(undefined, { at: [0, 0, 1] }), /mesh comes second/],
    ['a list of meshes', part({}, [tile(), tile()]), /an array of 2 .* merge\(/],
    ['a builder', part({}, new MeshBuilder()), /pass builder\.build\(\)/],
    ['a function', part({}, () => tile()), /call it/],
    ['an asset', part({}, house), /ctx\.use\(asset, \{ prefix: 'a' \}\)/],
  ]);
  it('a parent nobody added, naming the closest one and the parts so far', () => {
    expect(
      wrong((ctx) => {
        ctx.group('turret');
        ctx.part('barrel', tile(), { parent: 'turet' });
      }),
    ).toMatch(/^T3D_PART_UNKNOWN.*did you mean 'turret'.*parts so far: turret/);
  });
  it('a camelCase name, spelling the right one', () => {
    expect(wrong((ctx) => ctx.part('wheelLeft', tile()))).toMatch(/rename it to wheel_left:/);
  });
});

describe('a mesh that cannot be drawn is refused by ctx.part, not by the exporter', () => {
  const m = tile();
  const edited = (edit: object) => (ctx: LooseContext) => ctx.part('a', { ...m, ...edit });
  const nan = m.positions.slice();
  nan[4] = Number.NaN;
  refuses([
    ['NaN positions', edited({ positions: nan }), /has NaN in positions \(vertex 1\)/],
    ['short normals', edited({ normals: m.normals.slice(3) }), /12 position values but 9 of norm/],
    ['no colours', edited({ colors: undefined }), /has no colors/],
    ['plain arrays', edited({ uvs: [...m.uvs] }), /uvs that are not a Float32Array/],
    ['an index past the end', edited({ indices: Uint32Array.of(0, 1, 9) }), /uses vertex 9.*are 4/],
    ['half a triangle', edited({ indices: Uint32Array.of(0, 1) }), /whole triangles/],
  ]);
});

describe('an edited mesh', () => {
  const nudge = (m: { positions: Float32Array }): void => {
    m.positions[0] = (m.positions[0] ?? 0) + 5;
  };
  it('is refused after ctx.part took it: the part would move too', () => {
    const late = /mesh of part 'a' in 'probe' was edited .* edit a copy/;
    expect(
      wrong((ctx) => {
        const m = tile();
        ctx.part('a', m);
        nudge(m);
      }),
    ).toMatch(late);
    expect(
      wrong((ctx) => {
        const m = tile();
        ctx.part('a', m);
        nudge(m);
        ctx.part('b', m);
      }),
    ).toMatch(late);
  });
  it('is refused in the next build when it lives outside: every LOD would differ', () => {
    const shared = tile();
    const drift = (ctx: LooseContext): void => {
      nudge(shared);
      ctx.part('a', shared);
    };
    expect(wrong(drift)).toBe('none');
    expect(wrong(drift)).toMatch(/was edited/);
  });
  it('is fine before ctx.part, and one mesh may serve many parts', () => {
    expect(
      wrong((ctx) => {
        const m = tile();
        nudge(m);
        ctx.part('a', m);
        ctx.part('b', m, { at: [0, 2, 0] });
      }),
    ).toBe('none');
  });
});

describe('build() refuses', () => {
  refuses([
    ['to be async', async (ctx) => ctx.part('a', tile()), /is async: every part added after/],
    ['a returned mesh', () => tile(), /returns a mesh and adds no part \| .*ctx\.part\('hull'/],
    ['Math.random', () => Math.random(), /^T3D_AMBIENT_RANDOM.*ctx\.rng/],
    ['two values for three LODs', (ctx) => ctx.pick([1, 2]), /got 2 values, not one per LOD/],
    ['ctx.pick(1, 2, 3)', (ctx) => ctx.pick(1, 2, 3), /pass one array of three/],
    [
      'coverage by hand',
      (ctx) => ctx.weathered({}),
      /ctx\.weathered got .*, not a list.*weather\(ctx/,
    ],
    ['a joint without a place', joint({}), /joint 'j' in 'probe' at is missing/],
    ['an unknown joint', joint({ at: [0, 0, 0], kind: 'ball' }), /kind is 'ball'.*'flush'/],
    ['a bone without a tail', (ctx) => ctx.bone('b', { head: [0, 0, 0] }), /tail is missing/],
    ['a limit in radians', limit(Math.PI / 2), /limit max is 1\.5708, which is 90° in radians/],
  ]);
  it('an async build that fails later, without leaving its rejection unhandled', async () => {
    const loose: unknown[] = [];
    const note = (reason: unknown): unknown => loose.push(reason);
    process.on('unhandledRejection', note);
    const late = async (): Promise<void> => {
      await null;
      throw new RangeError('late');
    };
    try {
      expect(wrong(late)).toMatch(/is async: every part added after/);
      await Bun.sleep(5);
    } finally {
      process.off('unhandledRejection', note);
    }
    expect(loose).toEqual([]);
  });
  it('puts Math.random back, also when the build throws', () => {
    const before = Math.random;
    expect(wrong(() => Math.random())).toMatch(/T3D_AMBIENT_RANDOM/);
    expect(Math.random).toBe(before);
  });
  it('a ctx kept for later', () => {
    let kept: LooseContext | undefined;
    expect(
      wrong((ctx) => {
        kept = ctx;
        ctx.group('a');
      }),
    ).toBe('none');
    expect(said(() => kept?.group('late'))).toMatch(
      /part\('late'\) runs after the build of 'probe'/,
    );
  });
});

function joint(options: object) {
  return (ctx: LooseContext) => ctx.joint('j', { from: 'a', to: 'b', axis: [0, 0, 1], ...options });
}
function limit(max: number) {
  return (ctx: LooseContext) =>
    ctx.bone('b', { head: [0, 0, 0], tail: [0, 0, 1], limit: { axis: [0, 1, 0], min: 0, max } });
}

describe('motion refuses', () => {
  const move = (motion: unknown) => (ctx: LooseContext) =>
    ctx.part('door', tile(), { at: [0, 0, 0], motion });
  const sway = { kind: 'sway', axis: [0, 0, 1], hz: 1 };
  refuses([
    ['deg', move({ ...sway, deg: 90 }), /did you mean 'degrees'/],
    ['no angle', move(sway), /degrees is missing/],
    ['Math.PI / 2 as degrees', move({ ...sway, degrees: Math.PI / 2 }), /takes degrees: 90/],
    ['rpm', move({ kind: 'spin', axis: [0, 0, 1], rpm: 60 }), /'rpm' \| .*rpm \/ 60/],
    ["axis 'z'", move({ ...spin, axis: 'z' }), /axis is 'z', not three/],
    ['a short axis', move({ ...spin, axis: [0, 1] }), /axis is \[0, 1\], not three/],
    ['a bare word', move('spin'), /it is 'spin', not one motion/],
    ['a list', move([spin]), /not one motion/],
  ]);
  it('a wheel modelled in place, without a pivot', () => {
    const wheel = (options: object) =>
      wrong((ctx) => ctx.part('wheel', tile([5, 0, 0]), { motion: spin, ...options }));
    expect(wheel({})).toMatch(
      /turns about the origin, 5\.52 m from its mesh.*at: \[5\.5, 0\.5, 0\]/,
    );
    // Said out loud, an orbit round the origin is allowed.
    expect(wheel({ at: [0, 0, 0] })).toBe('none');
  });
  it('small sways and odd degrees pass', () => {
    for (const degrees of [1.5, 4, 11, 33, 0.26, -11, 90])
      expect(wrong(move({ ...sway, degrees }))).toBe('none');
  });
});

describe('ctx.use refuses', () => {
  const use = (child: unknown, options: unknown) => (ctx: LooseContext) => ctx.use(child, options);
  refuses([
    ['no options', use(house, undefined), /has no options \| .*prefix: 'house_3'/],
    ['no prefix', use(house, {}), /has prefix undefined/],
    ['a failed import', use(undefined, { prefix: 'h' }), /got undefined \| the import or lookup/],
    ['a compiled asset', use(compile(house), { prefix: 'h' }), /pass what defineAsset returns/],
    ['a scale', use(house, { prefix: 'h', scale: 2 }), /'scale' \| an instance has no scale/],
  ]);
  it('a circle, naming it', () => {
    const budget = { triangles: [9, 9, 9] } as const;
    const a: Asset = defineAsset({
      name: 'aa',
      kind: 'prop',
      budget,
      build: (ctx) => ctx.use(b, { prefix: 'b' }),
    });
    const b: Asset = defineAsset({
      name: 'bb',
      kind: 'prop',
      budget,
      build: (ctx) => ctx.use(a, { prefix: 'a' }),
    });
    expect(said(() => compile(a))).toMatch(/in a circle: (aa → bb → aa|bb → aa → bb)/);
    // The failed build leaves nothing behind.
    expect(said(() => compile(house))).toBe('none');
  });
  it('a build that makes and uses a new asset without end, and does not call it a circle', () => {
    const grow = (n: number): Asset =>
      defineAsset({
        name: `stem_${n}`,
        kind: 'prop',
        budget: { triangles: [9, 9, 9] },
        build: (ctx) => ctx.use(grow(n + 1), { prefix: 'n' }),
      });
    expect(said(() => compile(grow(0)))).toMatch(/nested 500 deep at 'stem_500' \| .*never ends/);
  });
});

describe('sockets and emitters refuse', () => {
  const smoke = { kind: 'smoke', rate: 5, life: 2, size: [0.1, 0.6] };
  refuses([
    ['no options', (ctx) => ctx.socket('grip'), /socket 'grip' in 'probe' has no options/],
    ['no kind', (ctx) => ctx.socket('grip', {}), /kind is missing.*'seat', 'mount'/],
    ['an unknown kind', (ctx) => ctx.socket('grip', { kind: 'gun' }), /kind is 'gun'/],
    ['smok', (ctx) => ctx.emitter('e', { ...smoke, kind: 'smok' }), /did you mean 'smoke'/],
    ['no rate', (ctx) => ctx.emitter('e', { ...smoke, rate: undefined }), /rate is missing/],
    ['one size', (ctx) => ctx.emitter('e', { ...smoke, size: 0.1 }), /a start and an end size/],
    ['a silent sound', (ctx) => ctx.emitter('e', { kind: 'sound' }), /has no sound clip/],
  ]);
});

describe('mesh helpers refuse what is not a mesh, and placements that would lose one', () => {
  const m = tile();
  const loose = { place, merge, translate } as unknown as Record<
    'place' | 'merge' | 'translate',
    (...a: unknown[]) => unknown
  >;
  it.each([
    ['merge(a, b)', () => loose.merge(m, m), /put them in brackets/],
    ['a hole in the list', () => loose.merge([m, undefined]), /merge: item 1 got undefined/],
    ['place of a list', () => loose.place([m], {}), /an array of 1 .*merge/],
    ['place(mesh, [x, y, z])', () => loose.place(m, [0, 0, 1]), /a placement is an object/],
    ['rotate', () => loose.place(m, { rotate: [0, 0, 1] }), /yaw \(about Z\), pitch/],
    ['pitch as text', () => loose.place(m, { pitch: '45' }), /pitch is '45', not a number/],
    ['scale 0', () => loose.place(m, { scale: 0 }), /scale is 0, which flattens/],
    ['two scales', () => loose.place(m, { scale: [1, 1] }), /scale is \[1, 1\]/],
    ['translate by nothing', () => loose.translate(m), /translate: by is missing/],
  ] as const)('%s', (_, call, message) => {
    expect(said(call)).toMatch(message);
  });
  it('a spiral may turn past a circle: only whole degrees are refused', () => {
    for (let i = 0; i < 200; i++) expect(said(() => place(m, { yaw: i * 2.39996 }))).toBe('none');
  });
  it('MeshBuilder: a short vertex and a triangle past the last one', () => {
    const vertex = (v: object) => new MeshBuilder().vertex(v as never);
    const v = { p: [0, 0, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] };
    expect(said(() => vertex({ ...v, color: undefined }))).toMatch(/color is undefined, not 3/);
    expect(said(() => vertex({ ...v, color: [1, 1, 1, 1] }))).toMatch(/not 3 numbers/);
    expect(said(() => new MeshBuilder().tri(0, 1, 2).build())).toMatch(/uses vertex 0.*are 0/);
  });
});
