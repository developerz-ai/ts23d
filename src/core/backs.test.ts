// The count must see every way a back gets to the eye, and none where an engine shows a skin.

import { describe, expect, it } from 'bun:test';
import { box, lathe, planar } from '../primitives/index.ts';
import { type CompiledAsset, compile, defineAsset, type PartOptions } from './asset.ts';
import { backMap, backViews, type Eye, SHEET_EYES } from './backs.ts';
import { BACKS_LIMIT, backFaults } from './backs-fault.ts';
import type { IntendedGap } from './intended.ts';
import { type Mesh, merge } from './mesh.ts';

const color: [number, number, number] = [0.5, 0.5, 0.5];
const cube = box({ size: [1, 1, 1], color });

const built = (
  parts: Readonly<Record<string, Mesh | readonly [Mesh, PartOptions]>>,
  gaps?: readonly IntendedGap[],
): CompiledAsset =>
  compile(
    defineAsset({
      name: 'fixture',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      ...(gaps ? { gaps } : {}),
      build(ctx) {
        for (const [name, p] of Object.entries(parts))
          if ('positions' in p) ctx.part(name, p);
          else ctx.part(name, ...p);
      },
    }),
  );

/** The winding turned, normals kept, on every triangle or on those `pick` names by their normal. */
const turned = (m: Mesh, pick: (n: number[]) => boolean = () => true): Mesh => ({
  ...m,
  indices: m.indices.map((v, i, all) => {
    const a = all[i - (i % 3)] ?? 0;
    const swap = [0, 2, 1][i % 3] ?? 0;
    return pick([...m.normals.subarray(a * 3, a * 3 + 3)]) ? (all[i - (i % 3) + swap] ?? 0) : v;
  }),
});

const [QUARTER, , SIDE, TOP] = SHEET_EYES as readonly [Eye, Eye, Eye, Eye, Eye];
const most = (a: CompiledAsset): number => Math.max(...backViews(a).map((v) => v.share));

describe('backs seen', () => {
  it('names the part with one face turned, how much of the view it takes and where', () => {
    const a = built({
      body: turned(cube, (n) => (n[2] ?? 0) > 0.5),
      post: [cube, { at: [3, 0, 0] }],
    });
    const top = backMap(a, TOP);
    expect(top.share).toBeCloseTo(0.5, 1); // one of two equal lids
    expect(top.parts.map((p) => p.part)).toEqual(['body']);
    // The lid is turned, so the eye looks down to the far wall: a floor that looks down as well.
    expect(top.parts[0]?.area).toBeCloseTo(1, 1);
    expect(top.parts[0]?.at[2]).toBeCloseTo(1, 5);
    expect(backMap(a, SIDE).share).toBe(0);
    expect(backFaults(backViews(a)).map((f) => f.part)).toEqual(['body']);
  });

  it('looks into an open tube and sees the back of its far wall', () => {
    const tube = lathe({
      profile: [
        [0.5, 0],
        [0.5, 1],
      ],
      segments: 16,
      color,
    });
    expect(backMap(built({ tube }), QUARTER).share).toBeGreaterThan(0.1);
    expect(backMap(built({ tube }), SIDE).share).toBe(0);
  });

  it('sees nothing on a closed body, to the same bytes twice', () => {
    const [a, b] = [backMap(built({ cube }), QUARTER), backMap(built({ cube }), QUARTER)];
    expect(most(built({ cube }))).toBe(0);
    expect(a.depth.some((z) => Number.isFinite(z))).toBe(true);
    expect([a.depth, a.back]).toEqual([b.depth, b.back]);
  });

  it('goes by the winding: a mirrored body is sound once its triangles are turned back', () => {
    const mirrored: Mesh = {
      ...cube,
      positions: cube.positions.map((v, i) => (i % 3 === 1 ? -v : v)),
      normals: cube.normals.map((v, i) => (i % 3 === 1 ? -v : v)),
    };
    expect(most(built({ side_l: cube, side_r: [mirrored, { at: [0, 3, 0] }] }))).toBeGreaterThan(
      0.2,
    );
    expect(most(built({ side_l: cube, side_r: [turned(mirrored), { at: [0, 3, 0] }] }))).toBe(0);
  });

  it('shows the front of a sheet built with both sides, from either side', () => {
    const points: [number, number, number][] = [
      [0, 0, 0.5],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0.5],
    ];
    const down = points.toReversed();
    expect(backMap(built({ sheet: planar({ points: down, color }) }), TOP).share).toBe(1);
    expect(most(built({ sheet: planar({ points: down, color, doubleSided: true }) }))).toBe(0);
    expect(most(built({ sheet: merge([cube, turned(cube)]) }))).toBe(0);
    // Two things, not one sheet: a plate drawn upside down 0.05 mm over a floor.
    const flat = points.map(([x, y]): [number, number, number] => [x, y, 0]);
    const plate = [planar({ points: flat.toReversed(), color }), { at: [0, 0, 5e-5] }] as const;
    expect(backMap(built({ floor: planar({ points: flat, color }), plate }), TOP).share).toBe(1);
  });

  it('shows the front of a two-sided sheet kilometres across, or kilometres out', () => {
    const sheet = (from: number, l: number): Mesh =>
      planar({
        points: [
          [from, 0, 0],
          [from + l, 0, 0.11 * l],
          [from + l, l, 0.33 * l],
          [from, l, 0.2 * l],
        ],
        color,
        doubleSided: true,
      });
    for (const [from, l] of [
      [0, 4],
      [6000, 4],
      [-6000, 12_000],
    ] as const)
      expect(most(built({ sheet: sheet(from, l) }))).toBe(0);
    // One side only is still seen from behind there.
    const one = sheet(6000, 4);
    const half = { ...one, indices: one.indices.slice(0, one.indices.length / 2) };
    expect(most(built({ half }))).toBeGreaterThan(0.9);
  });

  it('knows no back on a cutout or a pane, and sees one through both', () => {
    const lid = box({ size: [2, 2, 0.1], at: [0, 0, 2], color });
    for (const surface of ['cutout', 'glass'] as const) {
      expect(most(built({ card: [turned(cube), { surface }], base: cube }))).toBe(0);
      const under = built({ body: turned(cube), over: [lid, { surface }] });
      expect(backMap(under, TOP).share).toBe(1);
    }
    expect(backMap(built({ body: turned(cube), over: lid }), TOP).share).toBe(0);
  });

  it('leaves out a part declared open, says why, and still counts the others', () => {
    const wall = box({ size: [1, 1, 1], color, omit: ['right'] });
    const why = 'the next module stands here';
    const parts = { wall, wall_cap: [wall, { at: [2, 0, 0] }] } as const;
    const plain = backMap(built(parts), SIDE);
    expect(plain.share).toBe(1);
    const open = backMap(built(parts, [{ parts: ['wall'], why, open: true }]), SIDE);
    expect(open.share).toBeCloseTo(0.5, 1);
    expect(open.parts.map((p) => [p.part, p.why])).toEqual(
      expect.arrayContaining([
        ['wall', why],
        ['wall_cap', undefined],
      ]),
    );
    expect(new Set(open.back)).toEqual(new Set([0, 1, 2]));
    // A slot declared for the `gaps` gate says nothing about backs.
    expect(backMap(built(parts, [{ parts: ['wall'], why }]), SIDE).share).toBe(1);
  });

  it('takes a part that says it is opaque for what it is', () => {
    const [plain, said] = [
      built({ body: turned(cube) }),
      built({ body: [turned(cube), { surface: 'opaque' }] }),
    ];
    expect(most(plain)).toBe(1);
    expect(backViews(said)).toEqual(backViews(plain));
  });

  it('counts nothing where nothing is opaque, or nothing is there', () => {
    const card = [turned(cube), { surface: 'cutout' }] as const;
    const pane = [turned(cube), { surface: 'glass', at: [2, 0, 0] }] as const;
    const none = SHEET_EYES.map((e) => ({ view: e.label, share: 0, parts: [] }));
    for (const parts of [{ card }, { pane }, { card, pane }, {}]) {
      const a = built(parts);
      expect(backViews(a)).toEqual(none);
      for (const o of [{}, { px: 0.01 }, { size: 32 }]) {
        const m = backMap(a, TOP, o);
        expect(m).toMatchObject({ share: 0, parts: [] });
        // An empty picture, not one without end.
        expect([m.back.length, m.depth.length]).toEqual([m.width * m.height, m.width * m.height]);
        expect(m.depth.every((z) => z === Infinity)).toBe(true);
      }
    }
  });

  it('counts a back that is not declared open, whichever of two in one place comes first', () => {
    const plate = box({
      size: [1, 1, 0.1],
      color,
      omit: ['top', 'left', 'right', 'front', 'back'],
    });
    const gaps = [
      { parts: ['said'] as const, why: 'the next module stands here', open: true as const },
    ];
    for (const parts of [
      { said: plate, plain: plate },
      { plain: plate, said: plate },
    ])
      expect(backMap(built(parts, gaps), TOP).share).toBe(1);
  });

  it('adds pixels, not shares: ten parts of 0.1 % each are the 1 % that may show', () => {
    const sheet = (x: number, y: number, w: number, h: number, up: boolean): Mesh => {
      const points: [number, number, number][] = [
        [x, y, 0],
        [x + w, y, 0],
        [x + w, y + h, 0],
        [x, y + h, 0],
      ];
      return planar({ points: up ? points : points.toReversed(), color });
    };
    const strips = Array.from({ length: 10 }, (_, i) => sheet(0.99, i / 10, 0.01, 0.1, false));
    const a = built({
      floor: sheet(0, 0, 0.99, 1, true),
      ...Object.fromEntries(strips.map((m, i) => [`strip_${i}`, m])),
    });
    const top = backMap(a, TOP, { px: 0.01 });
    expect(top.parts.map((p) => p.share)).toEqual(Array(10).fill(0.001));
    expect(top.share).toBe(0.01);
    expect(backFaults([top])).toEqual([]);
  });

  it('refuses a size that is no size, of an empty asset too', () => {
    for (const a of [built({ body: cube }), { ...built({ body: cube }), parts: [] }])
      for (const size of [0, 15, -480, Number.NaN, Infinity])
        expect(() => backMap(a, TOP, { size })).toThrow('T3D_RENDER_OPTIONS');
  });

  it('refuses a picture with no pixel, or with too many', () => {
    const a = built({ body: cube });
    for (const o of [
      { px: 0 },
      { px: -1 },
      { px: 1e-6 },
      { px: Number.NaN },
      { size: 4 },
      { size: 0 },
    ])
      expect(() => backMap(a, TOP, o)).toThrow(/T3D_RENDER_OPTIONS: a picture of/);
  });

  it('draws no picture without end of a mesh whose corners are nowhere', () => {
    // Refused by ctx.part and by the non-finite gate; a gate beside that one must not throw first.
    const a = built({ body: cube });
    for (const [k, v] of [
      [4, Number.NaN],
      [5, Infinity],
      [5, -Infinity],
      [-1, Number.NaN],
    ] as const) {
      const positions = cube.positions.map((x, i) => (i === k || k < 0 ? v : x));
      const broken = { ...a, parts: a.parts.map((p) => ({ ...p, mesh: { ...cube, positions } })) };
      for (const e of SHEET_EYES)
        for (const o of [{}, { px: 0.01 }]) {
          const { width, height } = backMap(broken, e, o);
          expect(width * height).toBeWithin(1, 500_000);
        }
      expect(backViews(broken)).toHaveLength(5);
    }
  });
});

describe('back faults', () => {
  const view = (label: string, shares: Readonly<Record<string, number>>) => ({
    view: label,
    share: Object.values(shares).reduce((s, v) => s + v, 0),
    parts: Object.entries(shares).map(([part, share]) => ({
      part,
      share,
      area: share,
      at: [0, 0, 0] as const,
    })),
  });

  it('is silent up to the limit', () => {
    expect(backFaults([view('TOP', { a: BACKS_LIMIT })])).toEqual([]);
  });

  it('lists each part once, in its worst view, and names the others', () => {
    const faults = backFaults([
      view('TOP', { lid: 0.05, rim: 0.02 }),
      view('FRONT', { lid: 0.2, rim: 0.001 }),
    ]);
    expect(faults.map((f) => f.part)).toEqual(['lid', 'rim']);
    expect(faults[0]?.message).toContain('20.0 % of the asset in FRONT, at');
    expect(faults[0]?.message).toContain('too much in TOP as well');
  });

  it('lets the largest stand for several small ones that pass the limit together', () => {
    const [f, ...rest] = backFaults([view('TOP', { a: 0.006, b: 0.005, c: 0.004 })]);
    expect([f?.part, rest]).toEqual(['a', []]);
    expect(f?.message).toContain('one of several: 1.5 % in all');
  });
});
