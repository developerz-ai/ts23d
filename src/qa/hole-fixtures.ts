// Bodies with a hole through them, and what stands across it, for the `inside-out` tests.

import type { Mesh, Vec3 } from '../core/index.ts';

/** Four corners each, counter-clockwise from outside, as one mesh with flat normals; three when the
 *  last is given twice. */
export function quads(faces: readonly (readonly [Vec3, Vec3, Vec3, Vec3])[]): Mesh {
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
    indices: Uint32Array.from(
      faces.flatMap(([, , r, s], i) =>
        [0, 1, 2, ...(`${r}` === `${s}` ? [] : [0, 2, 3])].map((k) => i * 4 + k),
      ),
    ),
  };
}

/** A block 2 m high with a hole through it, both three-cornered: or what fills the hole between
 *  z = 0.9 and 1.1, on a collar that reaches into the block. */
export function threeCornered(what: 'block' | 'plug'): Mesh {
  const [far, low, top] = what === 'block' ? [2, 0, 2] : [0.6, 0.9, 1.1];
  const corner = (size: number, i: number, z: number): Vec3 =>
    [
      [size, 0, z] as const,
      [-size / 2, size * 0.8, z] as const,
      [-size / 2, -size * 0.8, z] as const,
    ][i % 3] ?? [0, 0, z];
  const rims = [0, 1, 2].flatMap((i) => {
    const [a, b] = [corner(far, i, low), corner(far, i + 1, low)];
    const [d, e] = [corner(0.3, i, low), corner(0.3, i + 1, low)];
    const up = ([x, y]: Vec3): Vec3 => [x, y, top];
    return [
      [a, b, up(b), up(a)],
      [up(a), up(b), up(e), up(d)],
      [b, a, d, e],
      ...(what === 'block' ? [[e, d, up(d), up(e)] as const] : []),
    ] as const;
  });
  const lids = [
    [corner(0.3, 0, top), corner(0.3, 1, top), corner(0.3, 2, top), corner(0.3, 2, top)],
    [corner(0.3, 1, low), corner(0.3, 0, low), corner(0.3, 2, low), corner(0.3, 2, low)],
  ] as const;
  return quads(what === 'block' ? rims : [...rims, ...lids]);
}

/** A slab 1 m wide between z = 0.9 and 1.1, its two faces cut along these x and y. */
export function cutSlab(cuts: readonly number[]): Mesh {
  const lines = [-0.5, ...cuts, 0.5];
  const pairs = lines.slice(1).map((to, i) => [lines[i] ?? 0, to] as const);
  return quads(
    pairs.flatMap(([a, b]) => [
      ...pairs.flatMap(
        ([d, e]) =>
          [
            [
              [a, d, 1.1],
              [b, d, 1.1],
              [b, e, 1.1],
              [a, e, 1.1],
            ],
            [
              [a, e, 0.9],
              [b, e, 0.9],
              [b, d, 0.9],
              [a, d, 0.9],
            ],
          ] as const,
      ),
      [
        [a, -0.5, 0.9],
        [b, -0.5, 0.9],
        [b, -0.5, 1.1],
        [a, -0.5, 1.1],
      ],
      [
        [b, 0.5, 0.9],
        [a, 0.5, 0.9],
        [a, 0.5, 1.1],
        [b, 0.5, 1.1],
      ],
      [
        [0.5, a, 0.9],
        [0.5, b, 0.9],
        [0.5, b, 1.1],
        [0.5, a, 1.1],
      ],
      [
        [-0.5, b, 0.9],
        [-0.5, a, 0.9],
        [-0.5, a, 1.1],
        [-0.5, b, 1.1],
      ],
    ]),
  );
}

/** A 2 m cube on the ground with a square hole of half width `h` through it along Z, the walls of
 *  the hole cut at these heights. */
export function holed(h: number, cuts: readonly number[] = []): Mesh {
  const ring = (r: number, z: number): Vec3[] => [
    [r, -r, z],
    [r, r, z],
    [-r, r, z],
    [-r, -r, z],
  ];
  const [outLow, outTop, inLow, inTop] = [ring(1, 0), ring(1, 2), ring(h, 0), ring(h, 2)];
  const levels = [0, ...cuts, 2];
  const wall = levels.slice(1).map((to, k) => [ring(h, levels[k] ?? 0), ring(h, to)] as const);
  const at = (r: readonly Vec3[], i: number): Vec3 => r[i % 4] ?? [0, 0, 0];
  return quads(
    [0, 1, 2, 3].flatMap((i) => [
      [at(outLow, i), at(outLow, i + 1), at(outTop, i + 1), at(outTop, i)] as const,
      ...wall.map(
        ([low, top]) => [at(low, i + 1), at(low, i), at(top, i), at(top, i + 1)] as const,
      ),
      [at(outTop, i), at(outTop, i + 1), at(inTop, i + 1), at(inTop, i)] as const,
      [at(outLow, i + 1), at(outLow, i), at(inLow, i), at(inLow, i + 1)] as const,
    ]),
  );
}
