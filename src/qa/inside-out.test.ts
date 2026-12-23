import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, MeshBuilder, merge } from '../core/index.ts';
import { box, lathe } from '../primitives/index.ts';
import { build, c, cube, flip } from './finding-fixtures.ts';
import { insideOut } from './inside-out.ts';
import { normalsMatchWinding } from './sanity.ts';

/** Winding and normals both turned: every check that compares the two still agrees. */
const inward = (m: Mesh): Mesh => ({ ...flip(m), normals: m.normals.map((v) => -v) });
const small = (at: readonly [number, number, number]): Mesh =>
  box({ size: [0.2, 0.2, 0.2], at: [...at], color: c });

describe('inside-out', () => {
  it('flags a closed body that looks inward, which normals-winding passes', () => {
    const asset = build([['body', inward(cube)]]);
    expect(normalsMatchWinding(asset)).toEqual([]);
    expect(insideOut(asset).map((f) => [f.part, f.code])).toEqual([['body', 'T3D_QA_INSIDE_OUT']]);
  });

  it('tells to turn only the normals that look inward: a mirror by hand leaves them right', () => {
    const [f] = insideOut(build([['body', flip(cube)]]));
    expect(f?.fix).toContain('negate the normals that look inward too');
    // Followed: the indices turned, the normals (outward already) kept.
    const turned = build([['body', flip(flip(cube))]]);
    expect([insideOut(turned), normalsMatchWinding(turned)]).toEqual([[], []]);
  });

  it('flags a lathe whose profile runs the wrong way, the way a mirrored wheel is drawn', () => {
    const wheel = (s: number): Mesh =>
      lathe({
        profile: [
          [0, s * -0.05],
          [0.4, s * -0.05],
          [0.4, s * 0.05],
          [0, s * 0.05],
        ],
        segments: 24,
        color: c,
      });
    expect(insideOut(build([['wheel', wheel(1)]]))).toEqual([]);
    expect(insideOut(build([['wheel', wheel(-1)]]))).toHaveLength(1);
  });

  it('finds one turned body among sound ones, beside them or half sunk in one', () => {
    for (const z of [1, 0.9]) {
      const [f] = insideOut(build([['body', merge([cube, inward(small([0, 0, z]))])]]));
      expect(f?.message).toContain('a body (12 triangles)');
    }
  });

  it('knows a cavity: it looks inward and lies inside another body', () => {
    expect(insideOut(build([['ball', merge([cube, inward(small([0, 0, 0.4]))])]]))).toEqual([]);
    // Its host may be another part.
    expect(
      insideOut(
        build([
          ['shell', cube],
          ['bubble', inward(small([0, 0, 0.4]))],
        ]),
      ),
    ).toEqual([]);
    // Another inward body is no host: both are wrong.
    expect(
      insideOut(build([['ball', merge([inward(cube), inward(small([0, 0, 0.4]))])]]))[0]?.message,
    ).toContain('2 bodies');
  });

  it('knows a bore drawn as a part of its own, flush with the mouth of its barrel', () => {
    const wall = (r: number, up: boolean): [number, number][] =>
      Array.from({ length: 41 }, (_, i) => [r, (up ? i : 40 - i) / 40]);
    const turned = (profile: [number, number][]): Mesh =>
      lathe({ profile, segments: 32, caps: false, color: c });
    const barrel = turned([[0, -0.05], [0.12, -0.05], ...wall(0.12, true), [0.1, 1]]);
    const bore = turned([...wall(0.1, false), [0, 0]]);
    const asset = (x: number) =>
      build([
        ['barrel', barrel],
        ['bore', bore, { at: [x, 0, 0] }],
      ]);
    expect(insideOut(asset(0))).toEqual([]);
    expect(insideOut(asset(0.05)).map((f) => f.part)).toEqual(['bore']);
    // On the skin all over is not inside: a body drawn again, turned.
    const again = build([
      ['body', cube],
      ['skin', inward(cube)],
    ]);
    expect(insideOut(again).map((f) => f.part)).toEqual(['skin']);
  });

  it('judges no pair of sheets that lie on one another, both facing up', () => {
    // A twisted quad split on either diagonal: four faces closed on their edges, no body.
    const [a, b, d, e] = [
      [0, 0, 0],
      [1, 0, 0.1],
      [1, 1, 0],
      [0, 1, 0.1],
    ] as const;
    for (const s of [1, -1]) {
      const m = new MeshBuilder();
      const at = (p: readonly [number, number, number]): number =>
        m.vertex({ p: [p[0], p[1] * s, p[2]], n: [0, 0, s], uv: [0, 0], color: c });
      for (const t of [
        [a, b, d],
        [a, d, e],
        [a, b, e],
        [b, d, e],
      ] as const)
        m.tri(at(t[0]), at(t[1]), at(t[2]));
      expect(insideOut(build([['cover', m.build()]]))).toEqual([]);
    }
  });

  it('flags an open tube drawn inside out inside a merged part: a rib, an axe eye', () => {
    const tube = lathe({
      profile: [
        [0.05, 0],
        [0.05, 0.3],
      ],
      segments: 12,
      caps: false,
      at: [0, 0, 1],
      color: c,
    });
    expect(insideOut(build([['axe', merge([cube, tube])]]))).toEqual([]);
    const found = insideOut(build([['axe', merge([cube, inward(tube)])]]));
    expect(found.map((f) => f.code)).toEqual(['T3D_QA_INSIDE_OUT']);
    expect(found[0]?.message).toContain('a body (24 triangles) drawn inside out');
  });

  it('knows a lining: the wall it lines stands behind it, in its own mesh or another part', () => {
    const wall = (r: number): Mesh =>
      lathe({
        profile: [
          [r, 0],
          [r, 0.5],
        ],
        segments: 16,
        caps: false,
        color: c,
      });
    const lining = inward(wall(0.28));
    expect(insideOut(build([['bin', merge([wall(0.3), lining])]]))).toEqual([]);
    expect(
      insideOut(
        build([
          ['bin', wall(0.3)],
          ['liner', lining],
        ]),
      ),
    ).toEqual([]);
    expect(insideOut(build([['liner', lining]]))).toHaveLength(1);
  });

  it('judges no shallow dish: either side of it may be the one meant', () => {
    const dish = (deep: number): Mesh =>
      lathe({
        profile: [
          [0.5, 0],
          [0.3, deep * 0.6],
          [0, deep],
        ],
        segments: 16,
        caps: false,
        color: c,
      });
    expect(insideOut(build([['dish', inward(dish(0.05))]]))).toEqual([]);
    expect(insideOut(build([['cup', inward(dish(0.6))]]))).toHaveLength(1);
  });

  it('judges no curved card that is drawn from both sides', () => {
    const half = lathe({
      profile: [
        [0.3, 0],
        [0.3, 0.5],
      ],
      segments: 16,
      caps: false,
      color: c,
    });
    const arch = { ...half, indices: half.indices.slice(0, 48) };
    // Its back alone is an arch drawn from the inside; with its face in place, a card.
    expect(insideOut(build([['back', inward(arch)]]))).toHaveLength(1);
    expect(
      insideOut(
        build([
          ['face', arch],
          ['back', inward(arch)],
        ]),
      ),
    ).toEqual([]);
    expect(insideOut(build([['arch', merge([arch, inward(arch)])]]))).toEqual([]);
    expect(insideOut(build([['arch', inward(arch), { surface: 'cutout' }]]))).toEqual([]);
  });

  it('judges no open sheet: it has no inside', () => {
    expect(
      insideOut(build([['sheet', inward({ ...cube, indices: cube.indices.slice(0, 6) })]])),
    ).toEqual([]);
  });

  /** A tarp of n × n quads that sags in the middle, face up; from 67 on under 2 % of its edges are
   *  open. */
  const tarp = (n: number, sag: number): Mesh => {
    const m = new MeshBuilder();
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const [x, y] = [i / n, j / n];
        const z = -2 * sag * (x * (1 - x) + y * (1 - y));
        m.vertex({ p: [x, y, z], n: [0, 0, 1], uv: [0, 0], color: c });
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        m.quad(a, a + 1, a + n + 2, a + n + 1);
      }
    return m.build();
  };

  it('judges no fine sheet either, whose rim is a small share of its edges', () => {
    expect(insideOut(build([['tarp', tarp(80, 0.05)]]))).toEqual([]);
  });

  it('judges a bowl by its depth, however fine its mesh', () => {
    for (const n of [20, 60, 80])
      expect(insideOut(build([['bowl', tarp(n, 0.2)]]))).toHaveLength(1);
  });

  it('still judges a body with a small hole in it', () => {
    const profile = Array.from({ length: 41 }, (_, i): [number, number] => {
      const a = (0.1 + (i / 40) * (Math.PI - 0.1)) as number;
      return [Math.max(0, 0.5 * dmath.sin(a)), -0.5 * dmath.cos(a)];
    });
    const ball = lathe({ profile, segments: 64, caps: false, color: c });
    expect(insideOut(build([['ball', ball]]))).toEqual([]);
    expect(insideOut(build([['ball', inward(ball)]]))).toHaveLength(1);
    // Open all the same: a back that is declared covered may show, however small the hole.
    const gaps = [{ parts: ['ball'] as const, why: 'the lamp fills it', open: true }];
    expect(insideOut(build([['ball', inward(ball)]], { gaps }))).toEqual([]);
  });

  it('leaves an open shell whose back is declared covered, as `backs` does; a closed one never', () => {
    // A valley: the next tile and the ground stand behind it. Turned, it would vanish from above.
    const valley = inward(box({ size: [4, 4, 1], color: c, omit: ['top'] }));
    const gaps = [{ parts: ['tile_*'] as const, why: 'the next tile stands here', open: true }];
    expect(insideOut(build([['tile_a', valley]]))).toHaveLength(1);
    expect(insideOut(build([['tile_a', valley]], { gaps }))).toEqual([]);
    expect(insideOut(build([['other', valley]], { gaps }))).toHaveLength(1);
    const slit = [{ parts: ['tile_*'] as const, why: 'an expansion joint' }];
    expect(insideOut(build([['tile_a', valley]], { gaps: slit }))).toHaveLength(1);
    expect(insideOut(build([['tile_a', inward(cube)]], { gaps }))).toHaveLength(1);
  });
});
