// Mistakes in what a recipe declares: defineAsset, families, parts, paint, finishes, clips, tune.
// The rules are read by gates and exporters long after the build, some only under a flag, so a
// slip must fail where it is written.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset } from './asset.ts';
import { definePart } from './define-part.ts';
import type { AssetDefinition } from './definition.ts';
import { defineFamily } from './family.ts';
import { place } from './transform.ts';
import { type LooseContext, said, tile, wrong } from './wrong-fixtures.ts';

const one = (ctx: LooseContext): unknown => ctx.part('lamp', tile());
/** What an asset with one part 'lamp' says to `over`. */
const declares = (over: object, build = one): string => wrong(build, over);
const refuses = (rows: readonly (readonly [string, object, RegExp])[]): void => {
  for (const [name, over, message] of rows)
    it(name, () => {
      expect(declares(over)).toMatch(message);
    });
};

describe('defineAsset refuses', () => {
  const real = { length: 1, width: 1, height: 1 };
  const measure = (m: object) => ({
    real: { ...real, measures: [{ label: 'w', value: 1, axis: 'x', parts: ['lamp'], ...m }] },
  });
  const tune = (t: object) => ({
    tune: { params: { w: { min: 0, max: 2, default: 1 } }, objectives: [{ kind: 'art' }], ...t },
  });
  refuses([
    ['another word for build', { generate() {} }, /'generate' \(did you mean 'build'\?\)/],
    ['no build', { build: undefined }, /has no build function/],
    ['no kind', { kind: undefined }, /has no kind/],
    ['measures beside real', { measures: [] }, /measures go inside real/],
    ['one source as text', { sources: 'https://x' }, /sources is 'https:\/\/x', not a list/],
    ['a check that is a name', { checks: ['touches'] }, /checks\[0\] is 'touches', not a check/],
    ['depth', { real: { length: 1, depth: 1, height: 1 } }, /did you mean 'width'/],
    ['no width', { real: { length: 1, height: 1 } }, /real has no width \| .*width along Y/],
    ['a measure on X', measure({ axis: 'X' }), /axis is 'X'.*did you mean 'x'/],
    ['one part as text', measure({ parts: 'lamp' }), /parts is 'lamp', not a list/],
    ['glow on a name', { glow: ['lamp'] }, /glow\[0\] is 'lamp', without a list of parts/],
    ['a glow colour as text', { glow: [{ parts: ['lamp'], color: '#ffd9a0' }] }, /hex\('#ffd9a0/],
    ['glow intensity', { glow: [{ parts: ['lamp'], intensity: 4 }] }, /did you mean 'strength'/],
    [
      'a gap that is open in words',
      { gaps: [{ parts: ['lamp'], why: 'x', open: 'yes' }] },
      /gaps\[0\]\.open is 'yes'/,
    ],
    ['a gap without a why', { gaps: [{ parts: ['lamp'] }] }, /gaps\[0\] has no why/],
    ['coverage in percent', { lodCoverage: [50, 20, 5] }, /not three falling fractions/],
    ['coverage as text', { lodCoverage: ['0.5', '0.2', '0'] }, /not three falling fractions/],
    ['a colour with a hole', { paint: { body: [0.5, undefined, 0.5] } }, /not a colour/],
    ['a colour as text', { paint: { body: ['0.5', '0.5', '0.5'] } }, /not a colour/],
    ['an unknown body', { physics: { body: 'fixed' } }, /physics\.body is 'fixed'/],
    ['weight', { physics: { weight: 20 } }, /did you mean 'mass'/],
    ['a mass as text', { physics: { mass: '20' } }, /^T3D_PHYSICS_INVALID.*physics\.mass is '20'/],
    ['one density', { physics: { density: 7850 } }, /not one per material/],
    ['an unknown shape', { art: { shape: 'agressive' } }, /did you mean 'aggressive'/],
    ['tune with nothing to minimise', tune({ objectives: undefined }), /^T3D_TUNE.*no objectives/],
    ['an empty objective', tune({ objectives: [null] }), /^T3D_TUNE.*objective is null/],
    ['an unknown objective', tune({ objectives: [{ kind: 'silhouete' }] }), /mean 'silhouette'/],
  ]);
  it('nothing at all, and a definition passed to compile', () => {
    expect(said(() => defineAsset(undefined as unknown as AssetDefinition))).toMatch(
      /defineAsset got undefined/,
    );
    const def = { name: 'x', kind: 'prop', budget: { triangles: [1, 1, 1] }, build() {} };
    expect(said(() => compile(def as never))).toMatch(/defineAsset did not make/);
    const asset = defineAsset(def as unknown as AssetDefinition);
    expect(said(() => compile(asset, 2 as never))).toMatch(/takes an object of options, got 2/);
    expect(said(() => compile(asset, { LOD: 2 } as never))).toMatch(/did you mean 'lod'/);
    // A spread asset keeps its brand and stays a definition.
    expect(said(() => defineAsset({ ...asset, seed: 2 }))).toBe('none');
  });
});

describe('names in glow, gaps and clearOf', () => {
  const lamps = (over: object, ...parts: string[]): string =>
    wrong((ctx) => {
      for (const p of parts) ctx.part(p, tile());
    }, over);
  const glow = (...parts: string[]) => ({ glow: [{ parts }] });
  it('a slip is refused with the part it meant', () => {
    expect(lamps(glow('lmap'), 'lamp')).toMatch(/^T3D_PART_UNKNOWN: glow .*did you mean 'lamp'/);
    expect(lamps(glow('healdamp_*'), 'headlamp_l')).toMatch(/did you mean 'headlamp_l'/);
    expect(lamps({ gaps: [{ parts: ['dor'], why: 'x' }] }, 'door')).toMatch(/gaps .*'door'/);
    const spin = { kind: 'spin', axis: [0, 0, 1], rps: 1 };
    expect(
      wrong((ctx) => {
        ctx.part('axle', tile());
        ctx.part('wheel', tile(), { motion: spin, clearOf: ['axel'] });
      }),
    ).toMatch(/clearOf of part 'wheel' .*did you mean 'axle'/);
  });
  it('a part this variant does not have is not a slip', () => {
    expect(lamps(glow('windows', 'beacon_*'), 'hall')).toBe('none');
    expect(lamps(glow('lamp_3'), 'lamp_0', 'lamp_1')).toBe('none');
    expect(lamps(glow('lamp_r'), 'lamp_l')).toBe('none');
    // Both spellings listed: both are meant.
    expect(lamps(glow('window', 'windows'), 'window')).toBe('none');
  });
});

describe('colours and finishes refuse', () => {
  const finish = (f: object) => ({ finishes: { velvet: f } });
  refuses([
    ['color', { paint: { body: { color: '#ffffff' } } }, /did you mean 'colour'/],
    ['a list of slots', { paint: ['body'] }, /not slots with colours/],
    ['a short hex', { paint: { body: '#fa0' } }, /write it as '#ffaa00'/],
    ['0..255 channels', { paint: { body: [255, 0, 0] } }, /0\.\.255 values are sRGB/],
    ['flat sheen keys', finish({ sheenColor: '#ffffff' }), /nest it: sheen/],
    ['a number as text', finish({ roughness: '0.5' }), /roughness is '0\.5'/],
    [
      'a key inside a block',
      finish({ sheen: { color: '#ffffff' } }),
      /sheen has no option 'color'/,
    ],
    ['an optics key', { optics: { glass: { IOR: 1.5 } } }, /did you mean 'ior'/],
    ['an unknown surface', { optics: { galss: { ior: 1.5 } } }, /did you mean 'glass'/],
  ]);
  it('a slot nobody declared, naming the closest', () => {
    const build = (ctx: LooseContext) => ctx.part('a', tile(), { paint: 'bdoy' });
    expect(wrong(build, { paint: { body: '#ff8800' } })).toMatch(/did you mean 'body'/);
  });
});

describe('clips refuse', () => {
  const [times, values] = [Float32Array.of(0, 1), new Float32Array(6)];
  const clip = (track: object | undefined) => ({
    clips: [{ name: 'open', seconds: 1, loop: false, ...(track ? { tracks: [track] } : {}) }],
  });
  const move = { part: 'lamp', path: 'translation', times, values };
  refuses([
    ['no tracks', clip(undefined), /has no tracks \| add keys/],
    ['a track without a target', clip({ ...move, part: undefined }), /track 0 moves nothing/],
    ['a bone and a part', clip({ ...move, bone: 'spine' }), /track 0 names a bone and a part/],
    ['a misspelt part', clip({ ...move, part: 'lmap' }), /did you mean 'lamp'/],
    ['position', clip({ ...move, path: 'position' }), /path is 'position'.*'translation'/],
    ['plain arrays', clip({ ...move, times: [0, 1] }), /not a Float32Array/],
    [
      'a zero quaternion',
      clip({ ...move, path: 'rotation', values: new Float32Array(8) }),
      /key 0 is not a unit quaternion \| .*\[0, 0, 0, 1\]/,
    ],
  ]);
  it('a sound clip and a still clip pass', () => {
    expect(declares(clip(move))).toBe('none');
  });
});

describe('families refuse', () => {
  const budget = { triangles: [9, 9, 9] } as const;
  const seen: number[] = [];
  const crate = defineFamily<{ width: number; lid?: boolean }>({
    kind: 'prop',
    budget,
    defaults: { width: 1 },
    build(_ctx, p) {
      seen.push(p.width);
      (p as { width: number }).width += 1;
    },
  });
  const variant = (v: object): string => said(() => crate.variant(v as never));
  it('a parameter that would do nothing', () => {
    expect(variant({ name: 'v', width: 3 })).toMatch(/move it inside: params: \{ width: 3 \}/);
    expect(variant({})).toMatch(/needs a name/);
    expect(said(() => defineFamily({ kind: 'prop', budget, defaults: {} } as never))).toMatch(
      /no build function/,
    );
    // An optional parameter without a default is not a slip.
    expect(variant({ name: 'v', params: { lid: true } })).toBe('none');
  });
  it('to let a later edit of the params change a defined variant, or one LOD the next', () => {
    const sizes: number[][] = [];
    const slab = defineFamily<{ size: number[]; at: { x: number } }>({
      kind: 'prop',
      budget,
      defaults: { size: [1, 1], at: { x: 0 } },
      build(_ctx, p) {
        sizes.push([...p.size, p.at.x]);
        p.size.push(9);
        p.at.x = 9;
      },
    });
    const params = { size: [2, 2] };
    const v = slab.variant({ name: 'slab', params });
    params.size[0] = 7;
    compile(v);
    compile(v, { lod: 1 });
    compile(slab.variant({ name: 'plain' }));
    expect(sizes).toEqual([
      [2, 2, 0],
      [2, 2, 0],
      [1, 1, 0],
    ]);
    expect(slab.defaults).toEqual({ size: [1, 1], at: { x: 0 } });
  });
  it('to copy what is known by identity: a mesh, an asset, a function', () => {
    const [mesh, asset, roof] = [tile(), crate.variant({ name: 'inner' }), (): number => 1];
    const got: unknown[] = [];
    const shed = defineFamily({
      kind: 'prop',
      budget,
      defaults: { mesh, kit: { asset, roof } },
      build: (_, p) => got.push(p.mesh, p.kit.asset, p.kit.roof),
    });
    compile(shed.variant({ name: 'shed' }));
    expect(got[0]).toBe(mesh);
    expect(got[1]).toBe(asset);
    expect(got[2]).toBe(roof);
  });
  it('to carry an edited parameter into the next LOD', () => {
    const v = crate.variant({ name: 'v', params: { width: 3 } });
    compile(v);
    compile(v, { lod: 1 });
    expect(seen).toEqual([3, 3]);
  });
});

describe('definePart', () => {
  const bolt = definePart({
    name: 'bolt',
    description: 'test',
    params: { size: [1, 1] as readonly number[] },
    build(_b, p) {
      const m = place(tile(), { scale: p.size[0] ?? 1 });
      (p.size as number[])[0] = 9;
      return m;
    },
  });
  it('refuses a build without a mesh, a call without ctx and a definition without params', () => {
    const def = { name: 'nut', description: 'test', params: {} };
    const nut = definePart({ ...def, build: (() => {}) as never });
    expect(said(() => nut.mesh())).toMatch(/part 'nut': its build got undefined instead of a mesh/);
    expect(said(() => bolt('bolt_0' as never, {} as never))).toMatch(/called without ctx/);
    const bare = { ...def, params: undefined, build: () => tile() };
    expect(said(() => definePart(bare as never))).toMatch(/has no params/);
  });
  it('refuses an edit of its cached mesh, which every later use would get', () => {
    const edit = (ctx: LooseContext): void => {
      const m = bolt.mesh();
      m.positions[0] = 7;
      ctx.part('a', m);
    };
    expect(wrong(edit)).toMatch(/the mesh of part 'bolt' was edited/);
  });
  it('gives each build its own parameters: an edit does not reach the defaults', () => {
    bolt.mesh({}, 1);
    expect(bolt.defaults.size).toEqual([1, 1]);
  });
});
