// Whoever writes a first animal starts from the defaults: they must pass the gates before anything is
// tuned. Here those that failed far off, at their far LODs; creature-defaults-lod0.test.ts takes six more
// at all three. Left out, for what a body costs to build: canid, ursid, cervid and a quadruped of no family,
// which passed as they were (all thirteen are in the fixtures; the wolf, fox and bear are recipes).

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '../core/index.ts';
import { runQa } from '../qa/index.ts';
import { bodyEdits } from './creature-body.ts';
import { checkCreature } from './creature-check.ts';
import { v3 } from './creature-curve.ts';
import { FIRST, firstAt } from './creature-defaults-fixtures.ts';
import { covering, GUARD, UNDERCOAT } from './creature-fur-cover.ts';
import { creatureCells } from './creature-lod.ts';
import { chestSection } from './creature-sections.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

describe('a first animal passes the gates at its far LODs', () => {
  for (const name of ['bovid', 'suid', 'winged'] as const)
    it(name, () => {
      const findings = firstAt(name, [1, 2]).flatMap((c) => runQa(c));
      expect(findings.map((f) => `${f.gate}: ${f.message}`)).toEqual([]);
    }, 300_000);
});

describe('what the defaults rest on', () => {
  it('a long cat’s chest is no wider than declared: its neck grew past it toward the broad head', () => {
    for (const length of [1.5, 1.95, 2.3])
      expect(chestSection(bonesOf({ ...FIRST.felid, length })).swell).toBeLessThan(1.03);
  });

  it('a wing’s membrane lies inside its bounds at every LOD: they planed its tip off far away', () => {
    // The mesher clamps a field to its box, so what stands out of it is cut off.
    const { winged } = FIRST;
    const b = bonesOf(winged);
    const grey = [0.5, 0.5, 0.5] as const;
    for (const lod of [0, 1, 2] as const) {
      const { res } = creatureCells(b, lod, false);
      const slab = bodyEdits(b, winged, lod, res, grey, grey).find((e) => 'field' in e);
      if (!slab || !('field' in slab)) throw new Error('the wing has no membrane');
      const [lo, hi] = slab.bounds;
      const rim = b.wings[0]?.membrane ?? [];
      const [p, q, r] = [rim[0], rim[2], rim[4]];
      if (!p || !q || !r) throw new Error('the membrane has no outline');
      const n = v3.norm(v3.cross(v3.sub(q, p), v3.sub(r, p)));
      let out = 0;
      for (const at of rim)
        for (const side of [-1, 1]) {
          // Out along the slab's normal from a corner, as far as the sheet goes and its blend beyond.
          const far = v3.add(at, v3.mul(n, side * 1.9 * res));
          if (far.some((x, k) => x < (lo[k] ?? 0) || x > (hi[k] ?? 0))) out++;
        }
      expect([lod, out]).toEqual([lod, 0]);
    }
  });

  it('a hoofed family stands on its hooves unless the author says otherwise', () => {
    for (const name of ['equid', 'bovid', 'cervid', 'suid'] as const) {
      expect(bonesOf(FIRST[name]).legs.every((l) => l.hoof !== null)).toBe(true);
      const paws = bonesOf({ ...FIRST[name], stance: 'digitigrade' });
      expect(paws.legs.every((l) => l.hoof === null)).toBe(true);
    }
    // Toes that are counted out are toes: the hooves passed over them in silence.
    const toes = bonesOf({ ...FIRST.equid, digits: { fore: 4 } }).legs;
    expect(toes.every((l) => l.hoof === null)).toBe(true);
    expect(bonesOf({ ...FIRST.equid, digits: {} }).stance).toBe('unguligrade');
    expect(bonesOf(FIRST.felid).stance).toBe('digitigrade');
    // A winged horse is a horse: its feet are its family's, not its wings'.
    const pegasus = bonesOf({ ...FIRST.equid, skeleton: 'winged' });
    expect(pegasus.legs.map((l) => l.hoof)).toEqual(bonesOf(FIRST.equid).legs.map((l) => l.hoof));
    expect(bonesOf({ ...FIRST.felid, skeleton: 'winged' }).stance).toBe('digitigrade');
  });

  it('past a wolf’s skin the coat has as many cards, larger; a density given is laid as given', () => {
    /** Two triangles of `m2` square metres. */
    const skin = (m2: number): Mesh => {
      const e = Math.sqrt(m2);
      return {
        positions: new Float32Array([0, 0, 0, e, 0, 0, e, e, 0, 0, e, 0]),
        normals: new Float32Array(12),
        uvs: new Float32Array(8),
        colors: new Float32Array(12),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      };
    };
    expect(covering({}, skin(1.6), 'body')).toEqual({ cards: {}, larger: 1 });
    const horse = covering({}, skin(5.6), 'body');
    expect((horse.cards.density ?? 0) * 5.6).toBeCloseTo(UNDERCOAT * 2, 1);
    expect((horse.cards.guard ?? 0) * 5.6).toBeCloseTo(GUARD * 2, 1);
    expect(horse.larger).toBeCloseTo(4 / 3, 9);
    expect(covering({}, skin(2.5), 'body').larger).toBeCloseTo(dmath.pow(1.25, 0.5), 6);
    expect(covering({ density: 900, guard: 90 }, skin(5.6), 'body')).toEqual({
      cards: {},
      larger: 1,
    });
  });

  it('one density given leaves the other fitted: a rhino asking for few guard hairs was refused', () => {
    // 16 m² of skin at 1740 undercoat cards per m² is past the 20 000 a coat may have.
    const area = 16;
    const side = Math.sqrt(area);
    const hide: Mesh = {
      positions: new Float32Array([0, 0, 0, side, 0, 0, side, side, 0, 0, side, 0]),
      normals: new Float32Array(12),
      uvs: new Float32Array(8),
      colors: new Float32Array(12),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };
    const { cards, larger } = covering({ guard: 200 }, hide, 'body');
    expect(cards.guard).toBeUndefined();
    expect((cards.density ?? Number.POSITIVE_INFINITY) * area).toBeCloseTo(UNDERCOAT * 2, 1);
    expect(larger).toBe(1);
    expect(covering({ density: 300 }, hide, 'body').cards.density).toBeUndefined();
  });

  it('refuses a face out of its range, naming the field and the range', () => {
    const face = (f: CreatureSpec['face']) => () =>
      checkCreature({ ...FIRST.canid, face: f ?? {} });
    expect(face({ tip: 9 })).toThrow(/T3D_RECIPE_INVALID.*face\.tip is 9, outside 0\.03\.\.0\.4/);
    expect(face({ stop: -5 })).toThrow(/T3D_RECIPE_INVALID.*face\.stop is -5, outside 0\.\.0\.6/);
    expect(face({ cheek: 40 })).toThrow(/T3D_RECIPE_INVALID.*face\.cheek is 40, outside 0\.\.0\.6/);
    expect(face({ tip: 0.155, stop: 0.3, cheek: 0.22 })).not.toThrow();
    // (A name every object has is no preset either: it built a head from a function.)
    const odd = JSON.parse('{"preset":"toString"}') as CreatureSpec['face'];
    expect(face(odd)).toThrow(/T3D_RECIPE_INVALID.*unknown face\.preset 'toString'/);
  });

  it('refuses a name nobody knows, which built the default in silence', () => {
    const named = (more: string) => () =>
      checkCreature({ ...FIRST.canid, ...(JSON.parse(more) as Partial<CreatureSpec>) });
    for (const [more, says] of [
      ['{"face":{"ears":"pointed"}}', "unknown face.ears 'pointed'"],
      ['{"face":{"pupil":"oval"}}', "unknown face.pupil 'oval'"],
      ['{"surface":"hair"}', "unknown surface 'hair'"],
      ['{"pose":{"tail":"down"}}', "unknown pose.tail 'down'"],
    ] as const)
      expect(named(more)).toThrow(says);
    expect(named('{"surface":"skin","face":{"ears":"none","pupil":"slit"}}')).not.toThrow();
  });
});
