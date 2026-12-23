// `inside-out` on bodies in bodies and on tubes: what lies inside what, and what is no body at all.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, merge, type Vec3 } from '../core/index.ts';
import { box, lathe } from '../primitives/index.ts';
import { build, c, flip } from './finding-fixtures.ts';
import { cutSlab, holed, quads, threeCornered } from './hole-fixtures.ts';
import { insideOut } from './inside-out.ts';

const inward = (m: Mesh): Mesh => ({ ...flip(m), normals: m.normals.map((v) => -v) });
/** A cube of side `size` about (0, 0, 1). */
const cubeOf = (size: number): Mesh =>
  box({ size: [size, size, size], at: [0, 0, 1 - size / 2], color: c });

describe('inside-out, bodies in bodies', () => {
  const [outer, cavity, core] = [cubeOf(1), cubeOf(0.6), cubeOf(0.2)];

  it('flags a turned body that stands in a cavity: only the cavity is excused', () => {
    const found = insideOut(
      build([
        ['shell', merge([outer, inward(cavity)])],
        ['core', inward(core)],
      ]),
    );
    expect(found.map((f) => f.part)).toEqual(['core']);
  });

  it('knows a shell, its cavity, a body in there and a bubble in that', () => {
    const nest = [outer, inward(cavity), core, inward(cubeOf(0.1))];
    expect(insideOut(build([['nest', merge(nest)]]))).toEqual([]);
    expect(insideOut(build([['nest', merge([outer, inward(cavity)])]]))).toEqual([]);
  });

  it('flags a turned body whose corners lie in the host and whose faces show in its hole', () => {
    const host = holed(0.25);
    expect(insideOut(build([['host', host]]))).toEqual([]);
    const slab = inward(box({ size: [1, 1, 0.2], at: [0, 0, 0.9], color: c }));
    expect(insideOut(build([['host', merge([host, slab])]]))).toHaveLength(1);
    // Cut along the rim of the hole, through its middle, and through a corner of it.
    for (const cuts of [[-0.25, 0.25], [0], [-0.25], [-0.4, 0, 0.4]])
      expect(insideOut(build([['host', merge([host, inward(cutSlab(cuts))])]]))).toHaveLength(1);
    // A narrow hole within one triangle of it, clear of its middle and its edges.
    const wide = inward(box({ size: [1.2, 1.2, 0.2], at: [0.36, 0, 0.9], color: c }));
    expect(insideOut(build([['host', merge([holed(0.1), wide])]]))).toHaveLength(1);
    // The same with the walls cut where the slab's faces run: none of their edges goes through one.
    const cut = holed(0.1, [0.9, 1.1]);
    expect(insideOut(build([['host', merge([cut, wide])]]))).toHaveLength(1);
    // A blade that crosses a narrow hole near its end: its middle and its thirds are in the block.
    const blade = inward(box({ size: [1.05, 0.02, 0.02], at: [-0.375, 0, 0.4], color: c }));
    expect(insideOut(build([['host', merge([holed(0.1), blade])]]))).toHaveLength(1);
    // Every edge of the face that shows runs along the rim: only its middle tells.
    const plug = inward(threeCornered('plug'));
    expect(insideOut(build([['host', merge([threeCornered('block'), inward(plug)])]]))).toEqual([]);
    expect(insideOut(build([['host', merge([threeCornered('block'), plug])]]))).toHaveLength(1);
    // Beside the hole, wholly in the material, it is a cavity.
    const beside = inward(box({ size: [0.3, 0.3, 0.2], at: [0.6, 0, 0.9], color: c }));
    expect(insideOut(build([['host', merge([host, beside])]]))).toEqual([]);
  });

  it('takes a touch for no crossing: a cavity whose edge leans on a corner of the hole', () => {
    const a: Vec3 = [0.5, 0, 0.5];
    const b: Vec3 = [0.6, 0.6, 0.5];
    const d: Vec3 = [0, 0.5, 0.5];
    const up = ([x, y]: Vec3): Vec3 => [x, y, 1.5];
    const prism = quads([
      [a, b, up(b), up(a)],
      [b, d, up(d), up(b)],
      [d, a, up(a), up(d)],
      [up(a), up(b), up(d), up(d)],
      [b, a, d, d],
    ]);
    expect(insideOut(build([['prism', prism]]))).toEqual([]);
    expect(insideOut(build([['prism', inward(prism)]]))).toHaveLength(1);
    expect(insideOut(build([['host', merge([holed(0.25), inward(prism)])]]))).toEqual([]);
  });
});

describe('inside-out, tubes open at both ends', () => {
  const pipe = (r: number, bands: number, segments: number): Mesh =>
    lathe({
      profile: Array.from({ length: bands + 1 }, (_, i) => [r, i / bands] as const),
      segments,
      caps: false,
      color: c,
    });
  /** So fine that its two rims are under 2 % of its edges, which counts as nearly closed. */
  const fine = (r: number): Mesh => pipe(r, 40, 64);

  it('passes a fine liner in a coarse wall: the wall is what one sees from outside', () => {
    const [wall, liner] = [pipe(0.3, 1, 16), inward(fine(0.28))];
    expect(insideOut(build([['pipe', merge([wall, liner])]]))).toEqual([]);
    expect(
      insideOut(
        build([
          ['wall', wall],
          ['liner', liner],
        ]),
      ),
    ).toEqual([]);
    expect(insideOut(build([['pipe', merge([fine(0.3), liner])]]))).toEqual([]);
  });

  it('flags it alone, and a fine bucket too: from outside one looks through its skin', () => {
    expect(insideOut(build([['liner', inward(fine(0.28))]]))).toHaveLength(1);
    expect(insideOut(build([['pipe', fine(0.28)]]))).toEqual([]);
    const bucket = lathe({
      profile: [[0, 0], ...Array.from({ length: 61 }, (_, i) => [0.3, i / 60] as const)],
      segments: 64,
      caps: false,
      color: c,
    });
    expect(insideOut(build([['bucket', bucket]]))).toEqual([]);
    expect(insideOut(build([['bucket', inward(bucket)]]))).toHaveLength(1);
  });

  it('flags a turned pipe however long, slit along its side, or bent', () => {
    /** The pipe 1 cm wide and `long`, along a leaning line. */
    const wire = (long: number, bands: number): Mesh => {
      const m = pipe(0.01, bands, 12);
      const at = (i: number): number => m.positions[i] ?? 0;
      return {
        ...m,
        positions: m.positions.map((v, i) => {
          const z = at(i - (i % 3) + 2) * long;
          return [v + 0.6 * z, v, 0.8 * z][i % 3] ?? 0;
        }),
      };
    };
    const slit = (m: Mesh): Mesh => ({
      ...m,
      indices: m.indices.filter((_, i) => Math.floor(i / 3) % 24 > 1),
    });
    /** The same, laid in an open ring 1.2 m wide: as wide as it is long. */
    const coil = (m: Mesh): Mesh => ({
      ...m,
      positions: m.positions.map((_, i) => {
        const [x = 0, y = 0, z = 0] = m.positions.subarray(i - (i % 3), i - (i % 3) + 3);
        const [turn, r] = [z * 1.9 * Math.PI, 0.6 + x];
        return [r * dmath.cos(turn), y, r * dmath.sin(turn)][i % 3] ?? 0;
      }),
    });
    const hose = coil(pipe(0.01, 16, 12));
    const slitHoses = [hose, coil(pipe(0.01, 64, 12)), coil(pipe(0.05, 16, 12))].map(slit);
    for (const m of [wire(1, 1), wire(30, 1), wire(3, 20), slit(wire(1, 1)), hose, ...slitHoses]) {
      expect(insideOut(build([['wire', m]]))).toEqual([]);
      expect(insideOut(build([['wire', inward(m)]]))).toHaveLength(1);
    }
  });

  it('gives one verdict, whatever order the faces come in', () => {
    // Two triangles a segment, one low and one high; the collar hides the backs of the low ones.
    const tube = inward(pipe(0.3, 1, 96));
    const collar = lathe({
      profile: [
        [0.4, 0.25],
        [0.4, 0.42],
      ],
      segments: 96,
      caps: false,
      color: c,
    });
    const T = tube.indices;
    const back = T.map((_, i) => T[T.length - 3 - (i - (i % 3)) + (i % 3)] ?? 0);
    for (const indices of [T, back])
      expect(
        insideOut(
          build([
            ['tube', { ...tube, indices }],
            ['collar', collar],
          ]),
        ).map((f) => f.part),
      ).toEqual(['tube']);
  });

  describe('the share of the skin that shows', () => {
    /** A collar round the low or the high triangles, over so many segments. */
    const collar = (z: number, segments: number, over: number): Mesh => {
      const profile = [
        [0.4, z - 0.08],
        [0.4, z + 0.08],
      ] as const;
      const m = lathe({ profile, segments, caps: false, color: c });
      return { ...m, indices: m.indices.slice(0, over * 6) };
    };
    const shows = (segments: number, high: number, order = (t: number): number => t): number =>
      insideOut(
        build([
          ['tube', sorted(inward(pipe(0.3, 1, segments)), order)],
          [
            'collars',
            merge([collar(1 / 3, segments, segments), collar(2 / 3, segments, segments - high)]),
          ],
        ]),
      ).length;
    /** The mesh with triangle `order(t)` in place t. */
    const sorted = (m: Mesh, order: (t: number) => number): Mesh => ({
      ...m,
      indices: m.indices.map((_, i) => m.indices[order(Math.floor(i / 3)) * 3 + (i % 3)] ?? 0),
    });

    // Two triangles a segment, all alike: a quarter of them is half the segments.
    it('is counted, not guessed: a quarter, or one triangle less', () => {
      expect([72, 79, 81, 88].map((high) => shows(160, high))).toEqual([0, 0, 1, 1]);
      expect([112, 119, 121, 128].map((high) => shows(240, high))).toEqual([0, 0, 1, 1]);
    });

    it('is the same with the hidden faces wherever anyone would sample', () => {
      // The faces that show are the high ones, every second, of the last 128 segments.
      const all = Array.from({ length: 480 }, (_, t) => t);
      const seen = new Set(all.filter((t) => t % 2 === 1 && t >= 2 * (240 - 128)));
      const spread = [
        ...new Set(all.slice(0, 96).map((i) => Math.floor(((i * 0.618034) % 1) * 480))),
      ];
      for (const places of [spread, all.filter((t) => t % 5 === 0)]) {
        const hidden = all.filter((t) => !seen.has(t));
        const at = new Map(places.map((place, i) => [place, hidden[i] ?? 0]));
        const rest = [...seen, ...hidden.slice(places.length)];
        const order = all.map((t) => at.get(t) ?? rest.shift() ?? 0);
        expect(shows(240, 128, (t) => order[t] ?? 0)).toBe(1);
      }
    });
  });

  it('flags a turned ball in a fine pipe: an open tube has no cavities', () => {
    const ball = inward(box({ size: [0.2, 0.2, 0.2], at: [0, 0, 0.4], color: c }));
    expect(insideOut(build([['pipe', merge([fine(0.3), ball])]]))).toHaveLength(1);
  });
});
