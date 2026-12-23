// Rust and dust for the far castings. A stain near by lies between two rings of a turned shell; far off
// those rings are gone, and wear asked for at the ones that are left finds nothing there: the lamp's and
// the hydrant's rust went out at the switch. So the far shell takes its colours from the near one: at each
// of its corners the value that, drawn out straight between the corners, comes nearest to what is seen up
// close (least squares over the near surface).

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

/** Longest step between two samples of the near surface, m. */
const STEP = 0.012;
const ROUNDS = 24;
const TURN = Math.PI * 2;

const point = (a: ArrayLike<number>, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];

/** Which corners a place on the shell lies between, and how much of each. */
type Shares = readonly (readonly [corner: number, share: number])[];

/** `far`, a shell of `sides` turned round Z with its first corner at `phase`, in the colours of `near`. */
export function carried(far: Mesh, near: Mesh, sides: number, phase = 0): Mesh {
  const heights = [
    ...new Set(Array.from({ length: far.positions.length / 3 }, (_, v) => ringZ(far, v))),
  ];
  heights.sort((a, b) => a - b);
  const shares = (p: Vec3): Shares => {
    const top = heights.length - 1;
    const above = heights.findIndex((z) => z >= p[2]);
    const hi = above < 0 ? top : Math.max(1, above);
    const [z0, z1] = [heights[hi - 1] ?? 0, heights[hi] ?? 1];
    const up = Math.min(1, Math.max(0, (p[2] - z0) / (z1 - z0 || 1)));
    const side = (((dmath.atan2(p[1], p[0]) - phase) / TURN + 1) % 1) * sides;
    const [s, on] = [Math.floor(side) % sides, side - Math.floor(side)];
    const next = (s + 1) % sides;
    return [
      [(hi - 1) * sides + s, (1 - up) * (1 - on)],
      [(hi - 1) * sides + next, (1 - up) * on],
      [hi * sides + s, up * (1 - on)],
      [hi * sides + next, up * on],
    ];
  };
  // Every round looks at every sample: flat arrays, not an object a sample.
  const seen = samples(near);
  const n = seen.length;
  const [corner, part] = [new Uint32Array(n * 4), new Float64Array(n * 4)];
  const [want, areas] = [new Float64Array(n * 3), new Float64Array(n)];
  seen.forEach(({ p, color, area }, i) => {
    shares(p).forEach(([c, share], q) => {
      corner[i * 4 + q] = c;
      part[i * 4 + q] = share;
    });
    want.set(color, i * 3);
    areas[i] = area;
  });
  const corners = heights.length * sides;
  const color = new Float64Array(corners * 3);
  const weight = new Float64Array(corners);
  for (let q = 0; q < n * 4; q++) {
    const c = corner[q] ?? 0;
    weight[c] = (weight[c] ?? 0) + (part[q] ?? 0) * (areas[q >> 2] ?? 0);
  }
  for (let round = 0; round < ROUNDS; round++) {
    const missing = new Float64Array(corners * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        let has = 0;
        for (let q = i * 4; q < i * 4 + 4; q++)
          has += (part[q] ?? 0) * (color[(corner[q] ?? 0) * 3 + k] ?? 0);
        const off = (want[i * 3 + k] ?? 0) - has;
        for (let q = i * 4; q < i * 4 + 4; q++) {
          const c = (corner[q] ?? 0) * 3 + k;
          missing[c] = (missing[c] ?? 0) + off * (part[q] ?? 0) * (areas[i] ?? 0);
        }
      }
    for (let i = 0; i < color.length; i++) {
      const w = weight[Math.floor(i / 3)] ?? 0;
      if (w > 0) color[i] = Math.max(0, (color[i] ?? 0) + (missing[i] ?? 0) / w);
    }
  }
  const colors = new Float32Array(far.colors);
  for (let v = 0; v < colors.length / 3; v++) {
    const on = shares(point(far.positions, v));
    if (on.some(([c, share]) => share > 0.01 && !(weight[c] ?? 0))) continue;
    for (const k of [0, 1, 2])
      colors[v * 3 + k] = on.reduce((sum, [c, share]) => sum + share * (color[c * 3 + k] ?? 0), 0);
  }
  return { ...far, colors };
}

/** Height of the ring a vertex belongs to: rings nearer than a tenth of a millimetre are one. */
const ringZ = (m: Mesh, v: number): number => Math.round((m.positions[v * 3 + 2] ?? 0) * 1e4) / 1e4;

/** Places spread over a mesh, STEP apart both ways, with their colour and their area. */
function samples(m: Mesh): { p: Vec3; color: Vec3; area: number }[] {
  const out: { p: Vec3; color: Vec3; area: number }[] = [];
  const side = (a: Vec3, b: Vec3): number => dmath.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let t = 0; t < m.indices.length; t += 3) {
    const three = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const at = (k: number): Vec3 => point(m.positions, three[k % 3] ?? 0);
    // From an end of the shortest side: the triangles of a post are metres long and a hand wide.
    const start = [0, 1, 2].reduce((best, k) =>
      side(at(k), at(k + 1)) < side(at(best), at(best + 1)) ? k : best,
    );
    const [p, q, r] = [at(start), at(start + 1), at(start + 2)];
    const [cp, cq, cr] = [0, 1, 2].map((k) => point(m.colors, three[(start + k) % 3] ?? 0)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const [u, v]: [Vec3, Vec3] = [
      [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      [r[0] - p[0], r[1] - p[1], r[2] - p[2]],
    ];
    const area =
      dmath.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2;
    const [across, along] = [u, v].map((e) => Math.max(1, Math.ceil(dmath.hypot(...e) / STEP))) as [
      number,
      number,
    ];
    const places: [number, number][] = [];
    for (let i = 0; i < across; i++)
      for (let j = 0; j < along; j++) {
        const [s, w] = [(i + 1 / 3) / across, (j + 1 / 3) / along];
        if (s + w < 1) places.push([s, w]);
      }
    for (const [s, w] of places) {
      const on = (k: 0 | 1 | 2): number => p[k] + u[k] * s + v[k] * w;
      const mix = (k: 0 | 1 | 2): number => cp[k] * (1 - s - w) + cq[k] * s + cr[k] * w;
      const color: Vec3 = [mix(0), mix(1), mix(2)];
      out.push({ p: [on(0), on(1), on(2)], color, area: area / places.length });
    }
  }
  return out;
}
