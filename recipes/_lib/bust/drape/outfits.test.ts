// Every dressed bust, its clothes on its own form: cloth wherever bare skin is not meant to show
// (D61, the "no skin through the cloth" check), and no arm sawn off flat (D579): the clothes taper
// into the socle.

import { beforeAll, describe, expect, it } from 'bun:test';
import { type Mesh, sculptField } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../../elf_head/build.ts';
import { ELF_OUTFIT } from '../../../elf_head/outfit.ts';
import { CHARACTERS } from '../../../face_demo/characters.ts';
import { GOBLIN_BUST } from '../../../goblin_head/build.ts';
import { GOBLIN_OUTFIT } from '../../../goblin_head/outfit.ts';
import { HUMAN_BUST } from '../../../human_head/build.ts';
import { HERO_OUTFIT } from '../../../human_head/outfit.ts';
import { cross, dot, mul, sub } from '../kit.ts';
import { armCut, torsoEdits } from '../torso.ts';
import { type Dressed, dressedBusts, point, reach } from './dressed.ts';
import type { Form } from './form.ts';
import { deg, type Outfit, sewn } from './tailor.ts';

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

/** The largest flat vertical face either side, m²: a sawn arm's. */
function sawn(m: Mesh): number {
  const by = new Map<number, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = point(m, m.indices[t] ?? 0);
    const n = cross(
      sub(point(m, m.indices[t + 1] ?? 0), a),
      sub(point(m, m.indices[t + 2] ?? 0), a),
    );
    const area = Math.sqrt(dot(n, n)) / 2;
    if (area < 1e-12 || Math.abs(n[1]) / (2 * area) < 0.985) continue;
    const plane = Math.round(a[1] / 0.002);
    by.set(plane, (by.get(plane) ?? 0) + area);
  }
  return Math.max(0, ...by.values());
}

describe('dressed busts', () => {
  let busts: Dressed[];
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
      ([1, 2] as const).flatMap((lod) =>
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

  it('fails on an empty shirt: inside a collar that stands up the neck there is a neck', () => {
    let stand = 0;
    for (const b of busts) {
      const clothes = sewn(b.pieces(1));
      for (let d = -180; d < 180; d += 15) {
        const a = deg(d);
        // Cloth 2 % up the neck, standing off it: one looks down past its rim.
        const n = b.form.normal(a, -0.02);
        if (reach(clothes, b.form.off(a, -0.02, 0.04), mul(n, -1)) > 0.04) continue;
        stand++;
        // (The hero's skin ended 4 mm above the neck's root, inside a collar 11 mm high.)
        const deep = b.outfit.shows(a) * b.form.length(a);
        expect([b.name, d, deep > 0.005]).toEqual([b.name, d, true]);
      }
    }
    expect(stand).toBeGreaterThan(12);
  });
});
