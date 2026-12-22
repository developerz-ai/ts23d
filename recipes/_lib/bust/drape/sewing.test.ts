// How the outfits are made: folds that hang (D583), threads that are really there (D582), a patch
// with an edge of its own (D581), and far cloth that keeps its colour without breaking into
// checkers (D336, D357).

import { beforeAll, describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../../elf_head/build.ts';
import { ELF_OUTFIT } from '../../../elf_head/outfit.ts';
import { CHARACTERS } from '../../../face_demo/characters.ts';
import { GOBLIN_BUST } from '../../../goblin_head/build.ts';
import { GOBLIN_OUTFIT } from '../../../goblin_head/outfit.ts';
import { HUMAN_BUST } from '../../../human_head/build.ts';
import { HERO_OUTFIT } from '../../../human_head/outfit.ts';
import { len, mul, sub, type V } from '../kit.ts';
import { type Dressed, dressedBusts, point, reach } from './dressed.ts';

const lum = (c: readonly number[]): number =>
  0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
const colour = (m: Mesh, i: number): V => [
  m.colors[i * 3] ?? 0,
  m.colors[i * 3 + 1] ?? 0,
  m.colors[i * 3 + 2] ?? 0,
];

/** The mesh's separate shells, each as its vertices. */
function shells(m: Mesh): number[][] {
  const up: number[] = [];
  const seen = new Map<string, number>();
  const id = Array.from({ length: m.positions.length / 3 }, (_, i) => {
    const key = point(m, i)
      .map((v) => v.toFixed(6))
      .join();
    const at = seen.get(key) ?? up.push(up.length) - 1;
    seen.set(key, at);
    return at;
  });
  const root = (i: number): number => {
    let r = i;
    while (up[r] !== r) r = up[r] ?? r;
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2])
      up[root(id[m.indices[t] ?? 0] ?? 0)] = root(id[m.indices[t + k] ?? 0] ?? 0);
  const by = new Map<number, number[]>();
  id.forEach((r, i) => {
    by.set(root(r), [...(by.get(root(r)) ?? []), i]);
  });
  return [...by.values()];
}

/** Stitches in a piece: separate shells 3 to 10 mm long, twice as long as they are wide. */
function threads(m: Mesh): number {
  return shells(m).filter((v) => {
    let [long, a, b]: [number, V, V] = [0, [0, 0, 0], [0, 0, 0]];
    for (const i of v)
      for (const j of v) {
        const d = len(sub(point(m, i), point(m, j)));
        if (d > long) [long, a, b] = [d, point(m, i), point(m, j)];
      }
    if (long < 0.003 || long > 0.01) return false;
    const u = mul(sub(b, a), 1 / long);
    const wide = Math.max(
      ...v.map((i) => {
        const w = sub(point(m, i), a);
        const h = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
        return len(sub(w, mul(u, h)));
      }),
    );
    return long > 4 * wide;
  }).length;
}

/** Share of a mesh's inner edges where the two triangles differ in value by more than a third. */
function checkers(m: Mesh): number {
  const by = new Map<string, number[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const c = v.reduce((s, i) => s + lum(colour(m, i)) / 3, 0);
    for (let k = 0; k < 3; k++) {
      const key = [v[k] ?? 0, v[(k + 1) % 3] ?? 0].sort((x, y) => x - y).join('|');
      by.set(key, [...(by.get(key) ?? []), c]);
    }
  }
  const pairs = [...by.values()].filter((c) => c.length === 2);
  const steps = pairs.filter((c) => Math.max(...c) > 1.35 * Math.max(1e-6, Math.min(...c)));
  return steps.length / Math.max(1, pairs.length);
}

/** Mean value of a mesh, by area. */
function value(m: Mesh): number {
  let [sum, total] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map((i) => point(m, i));
    if (!a || !b || !c) continue;
    const [p, q] = [sub(b, a), sub(c, a)];
    const area = len([
      p[1] * q[2] - p[2] * q[1],
      p[2] * q[0] - p[0] * q[2],
      p[0] * q[1] - p[1] * q[0],
    ]);
    sum += area * v.reduce((s, i) => s + lum(colour(m, i)) / 3, 0);
    total += area;
  }
  return sum / total;
}

/** Fold lines that fall: they drop by half their own length or more. */
function falling(lines: readonly (readonly V[])[]): (readonly V[])[] {
  return lines.filter((l) => {
    const [a, b] = [l[0], l[l.length - 1]];
    if (!a || !b) return false;
    const long = l.reduce((s, p, i) => s + (i > 0 ? len(sub(p, l[i - 1] ?? p)) : 0), 0);
    return Math.abs(a[2] - b[2]) > 0.5 * long;
  });
}

describe('how the outfits are made', () => {
  let busts: Dressed[];
  const named = (name: string): Dressed => {
    const b = busts.find((x) => x.name === name);
    if (!b) throw new Error(`no bust ${name}`);
    return b;
  };
  beforeAll(() => {
    busts = dressedBusts(
      [
        ['human_head', HUMAN_BUST, HERO_OUTFIT],
        ['elf_head', ELF_BUST, ELF_OUTFIT],
        ['goblin_head', GOBLIN_BUST, GOBLIN_OUTFIT],
      ],
      CHARACTERS,
    );
  }, 600_000);

  it('fails on lumps for folds (D583): cloth falls in folds down the body, on every bust', () => {
    // Level ripples round a chest are not folds.
    const level = Array.from({ length: 12 }, (_, i): V[] =>
      [0, 0.1, 0.2].map((a) => [0.1 * dmath.cos(a), 0.1 * dmath.sin(a), 0.01 * i]),
    );
    expect(falling(level).length).toBe(0);
    for (const b of busts) {
      const lines: (readonly V[])[] = [];
      b.pieces(0, (l) => lines.push(l));
      const down = falling(lines);
      expect([b.name, down.length >= 8, down.length > 0.6 * lines.length]).toEqual([
        b.name,
        true,
        true,
      ]);
    }
  });

  it('fails on unsewn garments (D582): the sculpted busts carry stitches of real thread', () => {
    for (const name of ['human_head', 'elf_head', 'goblin_head']) {
      const n = named(name)
        .pieces(0)
        .reduce((s, p) => s + threads(p.mesh), 0);
      expect({ name, sewn: n >= 12 }).toEqual({ name, sewn: true });
    }
  });

  it('fails on patches that read as decals (D581): a patch stands off its cloth by its own thickness', () => {
    const b = named('face_goblin');
    const all = b.pieces(0);
    const sack = all[0]?.mesh;
    if (!sack) throw new Error('no sack');
    // Cloth pieces a hand wide, whole (stitches and teeth are many shells or thin rods).
    const patches = all.filter(({ mesh }) => {
      const span = [0, 1, 2].map((e) => {
        const x = mesh.positions.filter((_, i) => i % 3 === e);
        return Math.max(...x) - Math.min(...x);
      });
      return Math.max(...span) < 0.09 && Math.min(...span) < 0.05 && mesh.indices.length > 600;
    });
    expect(patches.length).toBe(3);
    for (const { mesh } of patches) {
      const up: number[] = [];
      for (let i = 0; i < mesh.positions.length / 3; i += 3) {
        const q = b.form.locate(point(mesh, i));
        const [from, n] = [b.form.off(q.a, q.t, 0.05), mul(b.form.normal(q.a, q.t), -1)];
        const [over, under] = [reach(mesh, from, n), reach(sack, from, n)];
        if (Number.isFinite(over) && Number.isFinite(under)) up.push(under - over);
      }
      up.sort((x, y) => x - y);
      expect(up.length).toBeGreaterThan(30);
      expect(up[Math.floor(up.length / 4)] ?? 0).toBeGreaterThan(0.001);
    }
  });

  it('fails on far cloth in checkers or black (D336, D357): each piece keeps its colour', () => {
    const rng = createRng(3);
    for (const b of busts) {
      const near = b.pieces(1);
      b.pieces(2).forEach(({ mesh }, i) => {
        if (mesh.indices.length < 180) return;
        expect([b.name, i, checkers(mesh) < 0.15]).toEqual([b.name, i, true]);
        // (The first pieces are the same garments at every LOD; trims come and go after them.)
        const same = i < 2 ? near[i]?.mesh : undefined;
        if (!same) return;
        const ratio = value(mesh) / value(same);
        expect([b.name, i, ratio > 0.85 && ratio < 1.18]).toEqual([b.name, i, true]);
        // Wear sampled at each far vertex on its own is what broke: the check sees it.
        const noisy = Float32Array.from(mesh.colors, (_, k) => (k % 3 === 0 ? rng.next() : 0));
        for (let k = 0; k < noisy.length; k++) noisy[k] = noisy[k - (k % 3)] ?? 0;
        expect(checkers({ ...mesh, colors: noisy })).toBeGreaterThan(0.2);
      });
    }
  });
});
