import { describe, expect, it, spyOn } from 'bun:test';
import { createRng, dmath, type Mesh, type Vec3 } from '../core/index.ts';
import { sdf } from './sdf.ts';
import type { DetailRegion } from './sdf-detail.ts';
import { type Field, sd } from './sdf-ops.ts';
import { sampleSparse, slopeWithJump } from './sdf-sparse.ts';
import { valueNoise } from './value-noise.ts';

/** A lumpy solid with thin fins, a slit and pitting: slopes up to its declared bound. */
const lumpy: Field = sd.displace(
  sd.subtract(
    sd.smoothUnion(
      0.2,
      sd.ellipsoid([0, 0, 0], [0.9, 0.6, 0.7]),
      sd.box([0.6, 0.3, 0], [0.9, 0.06, 0.9], 0.02),
    ),
    sd.box([0, 0, 0.5], [0.07, 2, 0.8]),
  ),
  valueNoise(createRng(3), { scale: 0.3 }),
  0.04,
);

const H = 0.06;
/** Points per axis: whole blocks along x, a cut-off last block along y and z. */
const N = [41, 39, 42] as const;
const at = (i: number, j: number, k: number): [number, number, number] => [
  i * H - 1.2,
  j * H - 1.2,
  k * H - 1.2,
];

/**
 * The rule, point by point: sampled when any 4³ block it lies in may hold surface, else the sign of
 * the last of those blocks (`inner`: of the first, a cut-off block centred on what is left of it).
 */
function plain(field: Field, lipschitz: number, inner: boolean): Float32Array {
  const reach = lipschitz * 4 * H * Math.sqrt(3) * 0.5 + H;
  const floor = (v: number): number => (Math.abs(v) >= H / 100 ? v : v < 0 ? -H / 100 : H / 100);
  const blocks = (q: number, n: number): number[] =>
    [Math.floor(q / 4) - 1, Math.floor(q / 4)].filter(
      (b) => b >= 0 && b * 4 < n - 1 && q <= b * 4 + 4,
    );
  const mid = (b: number, n: number): number =>
    inner ? (b * 4 + Math.min(n - 1, b * 4 + 4)) / 2 : b * 4 + 2;
  const out: number[] = [];
  const asked: boolean[] = [];
  for (let k = 0; k < N[2]; k++)
    for (let j = 0; j < N[1]; j++)
      for (let i = 0; i < N[0]; i++) {
        const centres = blocks(k, N[2]).flatMap((c) =>
          blocks(j, N[1]).flatMap((b) =>
            blocks(i, N[0]).map((a) => field(at(mid(a, N[0]), mid(b, N[1]), mid(c, N[2])))),
          ),
        );
        const near = centres.some((c) => Math.abs(c) <= reach);
        asked.push(near);
        out.push(floor(near ? field(at(i, j, k)) : (centres.at(inner ? 0 : -1) ?? 0)));
      }
  // Then the surface is followed into the blocks left out: a wave of points beside another sign.
  const at3 = (id: number) => [
    id % N[0],
    Math.floor(id / N[0]) % N[1],
    Math.floor(id / N[0] / N[1]),
  ];
  for (let wave = [0]; wave.length > 0; ) {
    const signs = out.map((v) => v < 0);
    wave = asked.flatMap((was, id) => {
      if (was) return [];
      const c = at3(id);
      const beside = [1, N[0], N[0] * N[1]].some(
        (s, k) =>
          ((c[k] ?? 0) > 0 && signs[id - s] !== signs[id]) ||
          ((c[k] ?? 0) + 1 < (N[k] ?? 0) && signs[id + s] !== signs[id]),
      );
      return beside ? [id] : [];
    });
    for (const id of wave) {
      const [i = 0, j = 0, k = 0] = at3(id);
      out[id] = floor(field(at(i, j, k)));
      asked[id] = true;
    }
  }
  return Float32Array.from(out);
}

function sparse(field: Field, lipschitz: number, inner: boolean): Float32Array {
  const [nx, ny, nz] = N;
  const values = new Float32Array(nx * ny * nz);
  const done = new Uint8Array(values.length);
  sampleSparse({ nx, ny, nz, h: H, at, values, done, inner }, field, lipschitz);
  return values;
}

describe('sparse sampling', () => {
  it('gives every point the value of the plain rule, for fields steeper than their bound too', () => {
    // The root field of card hair and a sculpted hair cap (face_demo) are steeper than the bound
    // they come with: asking smaller blocks changed the meshes of both.
    const jump: Field = (p) => lumpy(p) + (Math.abs(p[1]) > 0.31 ? 0.4 : 0);
    for (const slope of [1, 3, 8])
      for (const inner of [false, true]) {
        const steep: Field = (p) => slope * jump(p);
        expect(sparse(steep, 1.25, inner)).toEqual(plain(steep, 1.25, inner));
      }
    // The two grids really differ there, so mixing up their rules shows.
    const steep: Field = (p) => 8 * jump(p);
    expect(plain(steep, 1.25, false)).not.toEqual(plain(steep, 1.25, true));
  }, 120_000);

  it('finds the surface of a field whose jumps add up inside one block', () => {
    // Each jump alone is one the bound allows for; together they lift the block's middle past it.
    const fields: [jump: number, f: (x: number) => number][] = [
      [20, (x) => (x < 0.5 ? -1 : x < 1.5 ? 19 : 39)],
      [7, (x) => (x < 1.25 ? -1 : x < 1.75 ? 6 : 12)],
      [20, (x) => (x < 0.5 ? -99 : x < 1.5 ? 19 : 39)],
    ];
    const n = 9;
    const at = (i: number, j: number, k: number): [number, number, number] => [i - 4, j, k];
    for (const [jump, f] of fields)
      for (const inner of [false, true]) {
        const values = new Float32Array(n * n * n);
        const done = new Uint8Array(values.length);
        const l = { nx: n, ny: n, nz: n, h: 1, at, values, done, inner };
        sampleSparse(l, (p) => f(p[0]), slopeWithJump(jump, 1));
        const wrong = [...values].flatMap((v, id) => (v < 0 === f((id % n) - 4) < 0 ? [] : [id]));
        expect([jump, inner, wrong]).toEqual([jump, inner, []]);
      }
  });

  it('asks for no point twice, and leaves out most of the grid', () => {
    const asked = new Map<string, number>();
    const count: Field = (p) => {
      const key = p.map((v) => Math.round(((v + 1.2) / H) * 2)).join();
      asked.set(key, (asked.get(key) ?? 0) + 1);
      // Moved up, so the surface reaches the cut-off last blocks along y.
      return lumpy([p[0], p[1] - 0.45, p[2]]);
    };
    for (const inner of [false, true]) {
      asked.clear();
      sparse(count, 1.25, inner);
      // The centre of a block is one of its points: the call that tests the block is its sample.
      expect(Math.max(...asked.values())).toBe(1);
      expect(asked.size).toBeLessThan((N[0] * N[1] * N[2]) / 2);
    }
  });

  it('queues a point to follow once, and none that is sampled already', () => {
    const n = 33;
    const at = (i: number, j: number, k: number): [number, number, number] => [i, j, k];
    /** How many points `follow` queues (the one list this module pushes to), and how many it asks. */
    const followed = (field: Field, inner: boolean) => {
      const values = new Float32Array(n * n * n);
      const done = new Uint8Array(values.length);
      let asked = 0;
      const ask: Field = (p) => {
        if (push.mock.calls.length > 0) asked++;
        return field(p);
      };
      const push = spyOn(Array.prototype, 'push');
      try {
        sampleSparse({ nx: n, ny: n, nz: n, h: 1, at, values, done, inner }, ask, 1.25);
        return { asked, queued: push.mock.calls.reduce((sum, items) => sum + items.length, 0) };
      } finally {
        push.mockRestore();
      }
    };
    // Every point beside six of the other sign, and every one sampled by its block.
    const chess: Field = (p) => ((p[0] + p[1] + p[2]) % 2 ? 0.5 : -0.5);
    for (const inner of [false, true])
      expect(followed(chess, inner)).toEqual({ asked: 0, queued: 0 });
    // Far steeper than its bound: blocks take a sign, and the surface is followed through them.
    const steep = followed((p) => 40 * (dmath.hypot(p[0] - 16, p[1] - 16, p[2] - 16) - 9.3), false);
    expect(steep.asked).toBeGreaterThan(100);
    expect(steep.queued).toBe(steep.asked);
  });

  it('meshes what sampling every point meshes, detail boxes included', () => {
    const face: DetailRegion = {
      bounds: [
        [0.4, -0.5, -0.5],
        [1.1, 0.5, 0.5],
      ],
      factor: 4,
    };
    const mesh = (field: Field, lipschitz: number, detail: readonly DetailRegion[]): Mesh =>
      sdf({
        field,
        bounds: [
          [-1.2, -1.2, -1.2],
          [1.2, 1.2, 1.2],
        ],
        resolution: H,
        color: [1, 1, 1],
        lipschitz,
        detail,
      });
    for (const detail of [[], [face]])
      for (const lipschitz of [2, 5])
        expect(mesh(lumpy, lipschitz, detail)).toEqual(mesh(lumpy, 1e6, detail));
    const steep = (p: Vec3): number => 8 * lumpy(p);
    // Steeper than its bound: the blocks left out are entered from where the surface leaves the others.
    expect(mesh(steep, 1.25, [])).toEqual(mesh(steep, 1e6, []));
  });
});
