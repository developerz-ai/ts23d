// `inside-out` on bodies in bodies and on tubes: what lies inside what, and what is no body at all.

import { describe, expect, it } from 'bun:test';
import { type Mesh, merge, type Vec3 } from '../core/index.ts';
import { box, lathe } from '../primitives/index.ts';
import { build, c, flip } from './finding-fixtures.ts';
import { insideOut } from './inside-out.ts';

const inward = (m: Mesh): Mesh => ({ ...flip(m), normals: m.normals.map((v) => -v) });
/** A cube of side `size` about (0, 0, 1). */
const cubeOf = (size: number): Mesh =>
  box({ size: [size, size, size], at: [0, 0, 1 - size / 2], color: c });

/** Four corners each, counter-clockwise from outside, as one mesh with flat normals. */
function quads(faces: readonly (readonly [Vec3, Vec3, Vec3, Vec3])[]): Mesh {
  const positions = faces.flatMap((f) => f.flat());
  const normals = faces.flatMap(([p, q, , s]) => {
    const [u, v] = [q.map((x, k) => x - (p[k] ?? 0)), s.map((x, k) => x - (p[k] ?? 0))];
    const [a = 0, b = 0, d = 0] = u;
    const [e = 0, f = 0, g = 0] = v;
    const n = [b * g - d * f, d * e - a * g, a * f - b * e];
    const l = Math.sqrt(n.reduce((sum, x) => sum + x * x, 0));
    return [0, 1, 2, 3].flatMap(() => n.map((x) => x / l));
  });
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    uvs: new Float32Array(faces.length * 8),
    colors: new Float32Array(faces.length * 12).fill(0.5),
    indices: Uint32Array.from(faces.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k))),
  };
}

/** A 2 m cube on the ground with a square hole of half width `h` through it along Z. */
function holed(h: number): Mesh {
  const ring = (r: number, z: number): Vec3[] => [
    [r, -r, z],
    [r, r, z],
    [-r, r, z],
    [-r, -r, z],
  ];
  const [outLow, outTop, inLow, inTop] = [ring(1, 0), ring(1, 2), ring(h, 0), ring(h, 2)];
  const at = (r: readonly Vec3[], i: number): Vec3 => r[i % 4] ?? [0, 0, 0];
  return quads(
    [0, 1, 2, 3].flatMap((i) => [
      [at(outLow, i), at(outLow, i + 1), at(outTop, i + 1), at(outTop, i)] as const,
      [at(inLow, i + 1), at(inLow, i), at(inTop, i), at(inTop, i + 1)] as const,
      [at(outTop, i), at(outTop, i + 1), at(inTop, i + 1), at(inTop, i)] as const,
      [at(outLow, i + 1), at(outLow, i), at(inLow, i), at(inLow, i + 1)] as const,
    ]),
  );
}

describe('inside-out, bodies in bodies', () => {
  const [outer, cavity, core] = [cubeOf(1), cubeOf(0.6), cubeOf(0.2)];

  it('flags a turned body that stands in a cavity: only the cavity is excused', () => {
    const found = insideOut(build([['nest', merge([outer, inward(cavity), inward(core)])]]));
    expect(found.map((f) => f.message)).toEqual([expect.stringContaining('a body (12 triangles)')]);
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
    // Beside the hole, wholly in the material, it is a cavity.
    const beside = inward(box({ size: [0.3, 0.3, 0.2], at: [0.6, 0, 0.9], color: c }));
    expect(insideOut(build([['host', merge([host, beside])]]))).toEqual([]);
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

  it('flags a turned ball in a fine pipe: an open tube has no cavities', () => {
    const ball = inward(box({ size: [0.2, 0.2, 0.2], at: [0, 0, 0.4], color: c }));
    expect(insideOut(build([['pipe', merge([fine(0.3), ball])]]))).toHaveLength(1);
  });
});
