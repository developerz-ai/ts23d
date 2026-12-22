import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, type Vec3 } from '../core/index.ts';
import { sdf } from './sdf.ts';
import type { DetailRegion } from './sdf-detail.ts';
import { type Field, sd } from './sdf-ops.ts';
import { sampleSparse } from './sdf-sparse.ts';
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
  for (let k = 0; k < N[2]; k++)
    for (let j = 0; j < N[1]; j++)
      for (let i = 0; i < N[0]; i++) {
        const centres = blocks(k, N[2]).flatMap((c) =>
          blocks(j, N[1]).flatMap((b) =>
            blocks(i, N[0]).map((a) => field(at(mid(a, N[0]), mid(b, N[1]), mid(c, N[2])))),
          ),
        );
        const near = centres.some((c) => Math.abs(c) <= reach);
        out.push(floor(near ? field(at(i, j, k)) : (centres.at(inner ? 0 : -1) ?? 0)));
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
    expect(mesh(steep, 1.25, [])).not.toEqual(mesh(steep, 1e6, []));
  });
});
