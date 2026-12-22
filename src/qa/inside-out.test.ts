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
      expect(f?.message).toContain('a closed body (12 triangles)');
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
    ).toContain('2 closed bodies');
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

  it('judges no open sheet: it has no inside', () => {
    expect(
      insideOut(build([['sheet', inward({ ...cube, indices: cube.indices.slice(0, 6) })]])),
    ).toEqual([]);
  });

  /** A tarp of n × n quads that sags in the middle, face up: under 2 % of its edges are open. */
  const tarp = (n: number): Mesh => {
    const m = new MeshBuilder();
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const [x, y] = [i / n, j / n];
        const z = -0.4 * (x * (1 - x) + y * (1 - y));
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
    expect(insideOut(build([['tarp', tarp(80)]]))).toEqual([]);
  });

  it('still judges a body with a small hole in it', () => {
    const profile = Array.from({ length: 41 }, (_, i): [number, number] => {
      const a = (0.1 + (i / 40) * (Math.PI - 0.1)) as number;
      return [Math.max(0, 0.5 * dmath.sin(a)), -0.5 * dmath.cos(a)];
    });
    const ball = lathe({ profile, segments: 64, caps: false, color: c });
    expect(insideOut(build([['ball', ball]]))).toEqual([]);
    expect(insideOut(build([['ball', inward(ball)]]))).toHaveLength(1);
  });
});
