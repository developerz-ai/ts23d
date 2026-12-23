// Stains laid on a flat face: a net of triangles in the face's own colour everywhere at its rim, and in
// the stain's inside, so that it fades out. As blocks of one colour, ruled along every edge, rust, moss and
// mud read as tape and paint.

import {
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type StripId,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/** A face the stains lie on: a point `along` it and up it, both in metres, and the texture there. */
export interface Wall {
  readonly at: (along: number, up: number) => Vec3;
  readonly n: Vec3;
  readonly strip: StripId;
  readonly uv: (along: number, up: number) => Vec2;
  readonly color: Vec3;
}

/** The +X (`side` 1) or −X face of a box `w` wide and `h` high at `x`, or with `turned` its ±Y face at that
 *  distance, mapped as `box` maps it. */
export function wallOf(
  o: { x: number; side: 1 | -1; w: number; h: number; turned?: boolean },
  strip: StripId,
  color: Vec3,
): Wall {
  const r = stripRect(strip);
  const { x, side, w, h, turned = false } = o;
  return {
    // `along` runs to the right as one looks at the face.
    at: (a, z) => (turned ? [-a * side, x * side, z] : [x * side, a * side, z]),
    n: turned ? [0, side, 0] : [side, 0, 0],
    strip,
    uv: (a, z) => [r.u0 + ((a + w / 2) / r.metres) * (r.u1 - r.u0), r.v0 + (z / h) * (r.v1 - r.v0)],
    color,
  };
}

/** `wall` for a face whose middle or foot does not lie at the origin. */
export const moved = (wall: Wall, by: Vec3): Wall => ({
  ...wall,
  at: (a, z) => {
    const p = wall.at(a, z);
    return [p[0] + by[0], p[1] + by[1], p[2] + by[2]];
  },
});

/** A net of `rows` over `columns`, wound to look along the wall's normal. */
function net(
  wall: Wall,
  rows: readonly (readonly { along: number; up: number; color: Vec3 }[])[],
): Mesh {
  const b = new MeshBuilder();
  const ids = rows.map((row) =>
    row.map(({ along, up, color }) =>
      b.vertex({ p: wall.at(along, up), n: wall.n, uv: wall.uv(along, up), color }),
    ),
  );
  for (let r = 0; r + 1 < ids.length; r++)
    for (let c = 0; c + 1 < (ids[r]?.length ?? 0); c++) {
      const [low, high] = [ids[r] ?? [], ids[r + 1] ?? []];
      b.quad(low[c] ?? 0, low[c + 1] ?? 0, high[c + 1] ?? 0, high[c] ?? 0);
    }
  return mappedOnto(b.build(), wall.strip);
}

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** A shape of fewer points is none: its corners came out as NaN, and took the whole part with them. */
function atLeast(n: number, points: readonly unknown[], what: string): void {
  if (points.length < n) throw new Error(`${what}: ${points.length} given, at least ${n} needed`);
}

/** Wet along the foot: `foot` at the height `from` (the ground), `body` half-way, gone at `tops`, a height
 *  for every column from the left to the right end. */
export function footStain(
  wall: Wall,
  w: number,
  tops: readonly number[],
  foot: Vec3,
  body: Vec3,
  from = 0,
): Mesh {
  atLeast(2, tops, 'heights of a foot stain, one for each end');
  const row = (k: number, color: Vec3) =>
    tops.map((top, i) => ({
      along: -w / 2 + (w * i) / (tops.length - 1),
      up: from + (top - from) * k,
      color,
    }));
  return net(wall, [row(0, foot), row(0.5, body), row(1, wall.color)]);
}

/** A run down from `up`, where a hinge or an anchor bleeds, `len` metres long and `w` wide. */
export function run(
  wall: Wall,
  o: { along: number; up: number; w: number; len: number },
  color: Vec3,
): Mesh {
  const row = (k: number, much: number) =>
    [-1, 0, 1].map((s) => ({
      along: o.along + (s * o.w) / 2,
      up: o.up - o.len * k,
      color: s === 0 ? mix(wall.color, color, much) : wall.color,
    }));
  return net(wall, [row(1, 0), row(0.5, 0.8), row(0, 1)]);
}

/** Paint gone with a sharp edge, as paint goes: one flake whose rim is `outline` (along, up), which a point
 *  in its middle sees whole; counter-clockwise as one looks at the wall. */
export function flake(wall: Wall, outline: readonly Vec2[], color: Vec3): Mesh {
  atLeast(3, outline, 'corners of a flake');
  const b = new MeshBuilder();
  const point = (along: number, up: number): number =>
    b.vertex({ p: wall.at(along, up), n: wall.n, uv: wall.uv(along, up), color });
  const mean = (k: 0 | 1): number => outline.reduce((sum, q) => sum + q[k], 0) / outline.length;
  const middle = point(mean(0), mean(1));
  const rim = outline.map(([a, z]) => point(a, z));
  for (const [i, v] of rim.entries()) b.tri(middle, v, rim[(i + 1) % rim.length] ?? 0);
  return mappedOnto(b.build(), wall.strip);
}

/** An upright arris at `along` that has lost its paint from `from` up to `to`: `deep` metres into the wall,
 *  a value for every height, to the left (`into` −1) or to the right (1). Bare wood, and round it a line of
 *  the coat under the paint, `rim` metres wide. */
export function chippedEdge(
  wall: Wall,
  o: {
    along: number;
    into: 1 | -1;
    from: number;
    to: number;
    deep: readonly number[];
    rim: number;
  },
  bare: Vec3,
  coat: Vec3,
): Mesh {
  atLeast(2, o.deep, 'depths of a chipped edge, one for each end');
  const b = new MeshBuilder();
  const n = o.deep.length - 1;
  const line = (extra: number, color: Vec3): number[] =>
    o.deep.map((d, i) => {
      const [a, z] = [o.along + o.into * (d + extra), o.from + ((o.to - o.from) * i) / n];
      return b.vertex({ p: wall.at(a, z), n: wall.n, uv: wall.uv(a, z), color });
    });
  const strip = (near: readonly number[], far: readonly number[]): void => {
    const [left, right] = o.into > 0 ? [near, far] : [far, near];
    for (let i = 0; i < n; i++)
      b.quad(left[i] ?? 0, right[i] ?? 0, right[i + 1] ?? 0, left[i + 1] ?? 0);
  };
  const zero = o.deep.map((_, i) => {
    const z = o.from + ((o.to - o.from) * i) / n;
    return b.vertex({ p: wall.at(o.along, z), n: wall.n, uv: wall.uv(o.along, z), color: bare });
  });
  strip(zero, line(0, bare));
  strip(line(0, coat), line(o.rim, coat));
  return mappedOnto(b.build(), wall.strip);
}

const at = (a: ArrayLike<number>, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];

/** The colour of the upright face of `m` that lies within a few millimetres of `p` and looks along `n`. */
export function under(m: Mesh, p: Vec3, n: Vec3): Vec3 | undefined {
  // Across the face, along it and up it.
  const [k, a] = Math.abs(n[0]) > 0.5 ? ([0, 1] as const) : ([1, 0] as const);
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    if ((m.normals[ids[0] * 3 + k] ?? 0) * n[k] < 0.9) continue;
    const [q, r, s] = ids.map((v) => at(m.positions, v));
    if (!q || !r || !s || Math.abs(q[k] - p[k]) > 0.004) continue;
    const cross = (u: Vec3, v: Vec3, w: Vec3): number =>
      (v[a] - u[a]) * (w[2] - u[2]) - (v[2] - u[2]) * (w[a] - u[a]);
    const all = cross(q, r, s);
    const [wq, wr, ws] = [cross(p, r, s) / all, cross(q, p, s) / all, cross(q, r, p) / all];
    if (Math.min(wq, wr, ws) < -0.02) continue;
    const [cq, cr, cs] = [at(m.colors, ids[0]), at(m.colors, ids[1]), at(m.colors, ids[2])];
    const mix = (c: 0 | 1 | 2): number => cq[c] * wq + cr[c] * wr + cs[c] * ws;
    return [mix(0), mix(1), mix(2)];
  }
  return undefined;
}

/** `dirt` splashed up a wall of `m`: a foot stain in the colour `m` has there, weathered as it is, so that
 *  nothing shows where it ends. */
export function stainOn(
  m: Mesh,
  wall: Wall,
  w: number,
  tops: readonly number[],
  dirt: Vec3,
  from = 0,
): Mesh {
  const stain = footStain(wall, w, tops, wall.color, wall.color, from);
  const colors = new Float32Array(stain.colors);
  for (let v = 0; v < colors.length / 3; v++) {
    const here = under(m, at(stain.positions, v), wall.n) ?? wall.color;
    const much = [0.85, 0.42, 0][Math.floor(v / tops.length)] ?? 0;
    colors.set(mix(here, dirt, much), v * 3);
  }
  return { ...stain, colors };
}
