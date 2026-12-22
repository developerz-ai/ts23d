// Every dressed bust, its clothes on its own form: cloth wherever bare skin is not meant to show
// (D61; worn.test.ts looks at the skin and the clothes together), and no arm sawn off flat (D579):
// the clothes taper into the socle. And how they are made: folds that hang (D583), seams of real
// thread (D582), a patch with an edge of its own (D581), dye with no stain in it (D580), and far
// cloth that keeps its colour without breaking into checkers (D336, D357).

import { beforeAll, describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, sculptField } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../../elf_head/build.ts';
import { ELF_OUTFIT } from '../../../elf_head/outfit.ts';
import { CHARACTERS } from '../../../face_demo/characters.ts';
import { GOBLIN_BUST } from '../../../goblin_head/build.ts';
import { GOBLIN_OUTFIT } from '../../../goblin_head/outfit.ts';
import { HUMAN_BUST } from '../../../human_head/build.ts';
import { HERO_OUTFIT } from '../../../human_head/outfit.ts';
import { add, mul, type V } from '../kit.ts';
import { armCut, torsoEdits } from '../torso.ts';
import { clothPatch } from './cloth.ts';
import { checkers, falling, openCloth, relief, seams, twin, value } from './cloth-checks.ts';
import { openEdge } from './creases.ts';
import { type Dressed, dressedBusts, point, reach } from './dressed.ts';
import type { Form } from './form.ts';
import { deg, type Outfit, sewn } from './tailor.ts';
import { sawn } from './worn-checks.ts';

/** Places below the neckline where nothing is worn: a ray comes down to the body itself, or past it
 *  by more than `chord` (a far LOD's wide facets cut across a round chest). */
function bare(m: Mesh, form: Form, o: Outfit, chord = 0.001): string[] {
  const out: string[] = [];
  for (let d = -180; d < 180; d += 12)
    for (let t = 0.1; t < 0.95; t += 0.085) {
      const a = deg(d);
      if (t < o.shows(a) + 0.03) continue;
      const n = form.normal(a, t);
      if (reach(m, form.off(a, t, 0.07), mul(n, -1)) > 0.07 + chord)
        out.push(`${d}°/${t.toFixed(2)}`);
    }
  return out;
}

describe('dressed busts', () => {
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

  it('fails on a body showing under the clothes: cloth all the way down, at every LOD', () => {
    expect(busts.length).toBe(8);
    // The check itself finds a hole: the hero in nothing but the shirt.
    const first = busts[0];
    if (!first) throw new Error('no bust');
    expect(
      bare(sewn(first.pieces(1).slice(0, 1)), first.form, first.outfit).length,
    ).toBeGreaterThan(50);
    const holes = busts.flatMap((b) =>
      ([0, 1, 2] as const).flatMap((lod) =>
        bare(sewn(b.pieces(lod)), b.form, b.outfit, lod === 2 ? 0.015 : 0.001).map(
          (at) => `${b.name} LOD${lod} ${at}`,
        ),
      ),
    );
    expect(holes).toEqual([]);
  }, 600_000);

  it('fails on arms sawn off flat (D579): no outfit ends in a cut face', () => {
    // The old bust: a torso cut by the shared arm cut has a plane of over 80 cm² each side.
    const { l, torso } = HUMAN_BUST;
    const cut = sculptField(torsoEdits(l, torso), { color: [1, 1, 1], mirror: 'y' }).field;
    const saw = armCut(l, torso);
    const y = torso.shoulders + (torso.armCut ?? 0);
    let old = 0;
    for (let x = -0.15; x < 0.15; x += 0.004)
      for (let z = 0.1; z < 0.32; z += 0.004)
        if (cut([x, y - 0.006, z]) < 0 && Math.abs(saw([x, y, z])) < 0.012) old += 1.6e-5;
    expect(old).toBeGreaterThan(0.008);
    for (const b of busts)
      expect([b.name, sawn(sewn(b.pieces(1))) < 0.0025]).toEqual([b.name, true]);
  });

  it('fails on lumps for folds (D583): cloth falls in folds down the body, on every bust', () => {
    // Level ripples round a chest are not folds.
    const level = Array.from({ length: 12 }, (_, i): V[] =>
      [0, 0.1, 0.2].map((a) => [0.1 * dmath.cos(a), 0.1 * dmath.sin(a), 0.01 * i]),
    );
    expect(falling(level).length).toBe(0);
    for (const b of busts) {
      const lines: (readonly V[])[] = [];
      const widths = new Map<readonly V[], number>();
      const made = b.pieces(0, (l, width) => {
        lines.push(l);
        widths.set(l, width);
      });
      const down = falling(lines);
      expect([b.name, down.length >= 8, down.length > 0.6 * lines.length]).toEqual([
        b.name,
        true,
        true,
      ]);
      // The lines are what the outfit asks for; the cloth along them has to stand or sink.
      const folds = (m: Mesh): number => {
        const h = down.map((l) => relief(m, b.form, l, widths.get(l) ?? 0)).sort((x, y) => x - y);
        return h[Math.floor(h.length / 2)] ?? 0;
      };
      const flat = clothPatch(b.form, {
        top: () => 0.05,
        bottom: () => 1,
        lift: 0.01,
        thick: 0.003,
        color: () => [1, 1, 1],
        size: [120, 24],
      });
      const garments = made.filter((p) => p.mesh.positions.length / 3 > 1000);
      // (Smooth cloth measures the body's own turn there, up to 2 mm on the dwarf's belly.)
      expect([b.name, folds(sewn(garments)) - folds(flat) > 0.0015]).toEqual([b.name, true]);
    }
  }, 600_000);

  it('fails on unsewn garments (D582): the sculpted busts’ seams are rows of thread on the cloth', () => {
    // Both edges of the mantle, twice; the cape's hem; both edges of the vest.
    for (const [name, sewnBy] of [
      ['human_head', 4],
      ['elf_head', 1],
      ['goblin_head', 2],
    ] as const) {
      const { pieces, form } = named(name);
      expect({ name, seams: seams(pieces(0), form) }).toEqual({ name, seams: sewnBy });
    }
  });

  it('fails on a stain with no cause (D580): open cloth is one colour on every garment', () => {
    for (const name of ['human_head', 'elf_head', 'goblin_head']) {
      const b = named(name);
      const folds: { line: readonly V[]; width: number }[] = [];
      const garments = b
        .pieces(0, (line, width) => folds.push({ line, width }))
        .filter((p) => p.mesh.positions.length / 3 > 1500);
      const uneven = (m: Mesh): number | undefined => {
        const open = openCloth(m, b.form, folds);
        return open.length < 30 ? undefined : Math.max(...open.map((v) => Math.abs(v - 1)));
      };
      const seen = garments.flatMap(({ mesh }) => {
        const by = uneven(mesh);
        if (by === undefined) return [];
        // (Blots of the outfit's own, a third darker, a hand's breadth apart.)
        const blot = mesh.colors.map(
          (c, i) => c * (dmath.sin(point(mesh, Math.floor(i / 3))[2] * 60) > 0 ? 0.66 : 1),
        );
        return [[by < 0.12, (uneven({ ...mesh, colors: blot }) ?? 0) > 0.2]];
      });
      expect(seen.length).toBeGreaterThanOrEqual(2);
      expect([name, seen.flat().every((ok) => ok)]).toEqual([name, true]);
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
    /** Component `i` of the way out of the form at a vertex. */
    const out = (m: Mesh, i: number): number => {
      const q = b.form.locate(point(m, Math.floor(i / 3)));
      return b.form.normal(q.a, q.t)[(i % 3) as 0 | 1 | 2];
    };
    /** Share of a patch's open edge that ends above the sack. */
    const daylight = (m: Mesh): number => {
      const edge = openEdge(m, 0.004);
      const above = edge.filter((p) => {
        const q = b.form.locate(p);
        const n = b.form.normal(q.a, q.t);
        return reach(sack, add(p, mul(n, 0.02)), mul(n, -1)) > 0.02;
      });
      return above.length / edge.length;
    };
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
      expect(up[Math.floor((3 * up.length) / 4)] ?? 1).toBeLessThan(0.007);
      // Its own edge is turned down into the cloth: no light under it, all the way round.
      expect(daylight(mesh)).toBe(0);
      // (The same patch as a sheet laid over the sack, with no thickness, has light all round.)
      const sheet = { ...mesh, positions: mesh.positions.map((v, i) => v + 0.006 * out(mesh, i)) };
      expect(daylight(sheet)).toBeGreaterThan(0.9);
    }
  });

  it('fails on far cloth in checkers or black (D336, D357): each piece keeps its colour', () => {
    const rng = createRng(3);
    for (const b of busts) {
      const near = b.pieces(1);
      b.pieces(2).forEach((far, i) => {
        const { mesh } = far;
        if (mesh.indices.length < 180) return;
        expect([b.name, i, checkers(mesh) < 0.15]).toEqual([b.name, i, true]);
        // (Whatever its number: trims come and go between the LODs.)
        const same = twin(far, near);
        if (!same) throw new Error(`${b.name}: no LOD1 piece like far piece ${i}`);
        const ratio = value(mesh) / value(same.mesh);
        expect([b.name, i, ratio > 0.85 && ratio < 1.18]).toEqual([b.name, i, true]);
        // Wear sampled at each far vertex on its own is what broke: the check sees it.
        const noisy = Float32Array.from(mesh.colors, (_, k) => (k % 3 === 0 ? rng.next() : 0));
        for (let k = 0; k < noisy.length; k++) noisy[k] = noisy[k - (k % 3)] ?? 0;
        expect(checkers({ ...mesh, colors: noisy })).toBeGreaterThan(0.2);
      });
    }
  });
});
