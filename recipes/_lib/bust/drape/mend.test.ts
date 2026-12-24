// Damage with a place. Failure first (D1431): nine garments were dusty, sunned and soiled evenly and nothing had
// ever happened to one of them; and a mark measured straight to the body faded out in the air under a cloak, or
// measured along the cloth alone lay on the shoulder above it too.
import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, triangleCount } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../../face_demo/characters.ts';
import { GOBLIN_BUST } from '../../../goblin_head/build.ts';
import { GOBLIN_OUTFIT } from '../../../goblin_head/outfit.ts';
import { HUMAN_BUST } from '../../../human_head/build.ts';
import { HERO_OUTFIT } from '../../../human_head/outfit.ts';
import { rayHit } from '../../finish/field.ts';
import { add, mul, type V } from '../kit.ts';
import { type ClothPoint, type ClothSpec, clothPatch } from './cloth.ts';
import { type Dressed, dressedBusts, point } from './dressed.ts';
import type { Form } from './form.ts';
import { marked, mended, type Tear } from './mend.ts';
import type { Tailor } from './tailor.ts';

/** A drum of radius 15 cm, 40 cm tall, its chart as a bust's: angle and way down. */
const out = (a: number): V => [dmath.cos(a), dmath.sin(a), 0];
const at = (a: number, t: number, off = 0): V =>
  add(mul(out(a), 0.15 + off), [0, 0, 0.4 - 0.4 * t]);
const tailor = (lod: 0 | 1 | 2): Tailor =>
  ({
    form: { at },
    lod,
    s: 1,
    rng: createRng(3),
    pick: (v: readonly unknown[]) => v[lod],
  }) as unknown as Tailor;
const tear: Tear = {
  path: [
    [-0.3, 0.4],
    [-0.15, 0.5],
    [0, 0.6],
  ],
  slit: [0.01, 0.01, 0.01],
  thread: [0.6, 0.5, 0.3],
};
const form = { at, normal: out } as unknown as Form;
/** Round the drum: fine near by, sixteen flats at LOD1 whose middles lie 2.9 mm under the round. */
const cloth = (lod: number): ClothSpec => ({
  top: () => 0.1,
  bottom: () => 0.9,
  lift: 0,
  thick: 0.002,
  color: () => [0.3, 0.3, 0.3],
  size: lod === 0 ? [180, 40] : [16, 4],
});
const sew = (lod: 0 | 1 | 2) => mended(tailor(lod), form, cloth(lod), tear, 'plain');

describe('a tear someone has closed', () => {
  it('is a dark slit under a row of thread at both near LODs, for few triangles', () => {
    for (const [lod, most] of [
      [0, 200],
      [1, 40],
    ] as const) {
      const [slit, thread] = sew(lod);
      if (!slit || !thread) throw new Error('nothing sewn');
      expect(slit.mesh.colors[0] ?? 1).toBeLessThan(0.1 * (thread.mesh.colors[0] ?? 0));
      const all = triangleCount(slit.mesh) + triangleCount(thread.mesh);
      expect(all).toBeWithin(10, most);
    }
    expect(sew(2)).toEqual([]);
  });

  it('lies on the cloth as it is meshed, its faces turned out', () => {
    // Failure first: laid on the face the cloth is cut from, LOD1's stitches hung up to 4 mm clear of it.
    for (const lod of [0, 1] as const)
      for (const { mesh: m } of sew(lod)) {
        const worn = clothPatch(form, cloth(lod));
        for (let v = 0; v < m.positions.length / 3; v++) {
          const [x, y, z] = point(m, v);
          const n = mul([x, y, 0], 1 / dmath.hypot(x, y));
          const under = rayHit(worn, add([x, y, z], mul(n, 0.02)), mul(n, -1));
          if (!under) throw new Error('no cloth under it');
          expect(Math.abs(dmath.hypot(x, y) - dmath.hypot(under[0], under[1]))).toBeLessThan(
            0.0018,
          );
        }
        for (let t = 0; t < m.indices.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => point(m, m.indices[t + k] ?? 0)) as [V, V, V];
          const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
          const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
          const [nx, ny] = [uy * vz - uz * vy, uz * vx - ux * vz];
          expect(nx * a[0] + ny * a[1]).toBeGreaterThan(-1e-12);
        }
      }
  });
});

describe('a mark on the cloth', () => {
  const mark = { at: [0, 0.5], r: 0.02, color: [0, 0, 0], by: 1 } as const;
  const lum = marked(tailor(0), [mark], () => [1, 1, 1]);
  const q = (p: V, n: V): ClothPoint => ({ a: 0, t: 0, p, n, h: 0, edge: 0.1 });

  it('shows on cloth that hangs well off the body', () => {
    for (const off of [0, 0.01, 0.018])
      expect(lum(q(at(0, 0.5, off), out(0)))[0]).toBeLessThan(0.05);
  });

  it('has a rim of its own round the middle, as a scorch has', () => {
    const burnt = { ...mark, color: [1, 0, 0], rim: [0, 0, 1] } as const;
    const seen = marked(tailor(0), [burnt], () => [1, 1, 1]);
    // From its middle straight down the cloth, a millimetre at a time.
    const way = Array.from({ length: 50 }, (_, mm) => seen(q(at(0, 0.5 + mm / 400), out(0))));
    expect(way[0]).toEqual([1, 0, 0]);
    const rim = way.findIndex(([r, , b]) => b > r + 0.4);
    expect(rim).toBeGreaterThan(8);
    expect(rim).toBeLessThan(30);
    expect(way[49]).toEqual([1, 1, 1]);
  });

  it('ends at its edge, and is not on the shoulder that faces up above it', () => {
    expect(lum(q(at(0, 0.62, 0.01), out(0)))[0]).toBe(1);
    expect(lum(q(at(0, 0.2), [0, 0, 1]))[0]).toBe(1);
  });
});

it('has happened to the traveller, the raider, the warden, the hero and the goblin', () => {
  const busts = dressedBusts(
    [
      ['human_head', HUMAN_BUST, HERO_OUTFIT],
      ['goblin_head', GOBLIN_BUST, GOBLIN_OUTFIT],
    ],
    CHARACTERS,
  );
  // The slit alone comes to a point at both ends: its first two vertices are one.
  const slits = (b: Dressed): number =>
    b.pieces(0).filter(({ mesh: m }) => {
      const [p, r] = [point(m, 0), point(m, 1)];
      return triangleCount(m) < 20 && dmath.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]) < 1e-9;
    }).length;
  const torn = busts.filter((b) => slits(b) > 0).map(({ name }) => name);
  expect(torn.sort()).toEqual(['face_elf', 'face_human', 'face_orc', 'goblin_head', 'human_head']);
});

it('has burnt the smith: black spots on the red wool, with whole cloth a hand further on', () => {
  const smith = dressedBusts([], CHARACTERS).find(({ name }) => name === 'face_dwarf');
  if (!smith) throw new Error('no smith');
  const lum = (m: Mesh, v: number): number =>
    0.3 * (m.colors[v * 3] ?? 0) +
    0.6 * (m.colors[v * 3 + 1] ?? 0) +
    0.1 * (m.colors[v * 3 + 2] ?? 0);
  /** How dark the darkest place of a garment is beside the cloth 3 to 6 cm round it: folds reach 0.5. */
  const darkest = (m: Mesh): number => {
    const all = Array.from({ length: m.positions.length / 3 }, (_, v) => v);
    return Math.min(
      ...all.map((v) => {
        const p = point(m, v);
        const round = all.filter((w) => {
          const r = point(m, w);
          const d = dmath.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]);
          return d > 0.03 && d < 0.06;
        });
        const mean = round.reduce((sum, w) => sum + lum(m, w), 0) / Math.max(1, round.length);
        return round.length > 5 ? lum(m, v) / mean : 1;
      }),
    );
  };
  const [wool] = smith.pieces(1);
  if (!wool) throw new Error('no garment');
  expect(darkest(wool.mesh)).toBeLessThan(0.37);
});
