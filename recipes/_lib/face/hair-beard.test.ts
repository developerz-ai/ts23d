import { describe, expect, it } from 'bun:test';
import { createRng, dmath, scalpGuides, sculptField, type Vec3 } from '@developerz.ai/ts23d';
import { reach } from '../bust/drape/dressed.ts';
import { hairSculpt, scalpOf } from './hair.ts';
import { beardBody, moustacheOf } from './hair-beard.ts';
import { faceCardStyle } from './hair-strands.ts';
import { faceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { DWARF } from './races.ts';
import type { Character } from './spec.ts';

const dwarf: Character = {
  race: DWARF,
  age: 0,
  weight: 0,
  asym: 0,
  tone: {
    base: [0.8, 0.6, 0.5],
    flush: [0.8, 0.5, 0.4],
    lips: [0.7, 0.4, 0.4],
    cool: [0.6, 0.5, 0.5],
    cavity: [0.3, 0.2, 0.2],
  },
  eyes: { iris: [0.3, 0.4, 0.5] },
};
const head = faceHead(dwarf, createRng(1));
const s = head.scale;
const root: Vec3 = [0.36, 0.16, 0.06];
const tip: Vec3 = [0.62, 0.34, 0.14];
const body = sculptField(beardBody(head, root, tip), { color: root }).field;

describe('face beard', () => {
  it('fails if the upper lip is bare under a full beard (D462): the moustache lies on it', () => {
    const sub = head.map(MIDLINE.subnasale);
    const lab = head.map(MIDLINE.labraleSup);
    const tache = moustacheOf(head);
    for (const side of [1, -1]) {
      // In front of the upper lip, a third of the way out to the mouth's corner.
      const p: Vec3 = [lab[0] + 0.002 * s, side * 0.011 * s, (sub[2] + lab[2]) / 2];
      expect(body(p)).toBeLessThan(0);
      expect(tache([lab[0], p[1], p[2]])).toBeLessThan(0);
    }
  });

  /** Seen from the front: is (y, z) covered by the far beard, ahead of the ears? */
  const far = hairSculpt(head, { cut: 'none', beard: 'full', root, tip }, 2)?.mesh;
  const covers = (y: number, z: number): boolean =>
    far !== undefined && Number.isFinite(reach(far, [1, y, z], [-1, 0, 0]));

  it('fails if the upper lip is bare at LOD1 (D1419): a built moustache lies under its few cards', () => {
    const m = hairSculpt(head, { root, tip, cut: 'short', beard: 'full' }, 1)?.mesh;
    if (!m) throw new Error('no hair');
    const lab = head.map(MIDLINE.labraleSup);
    const at = (i: number, c: number): number => m.positions[(m.indices[i] ?? 0) * 3 + c] ?? 0;
    /** Hair in front of the lip at this place, seen from ahead. */
    const covered = (y: number, z: number): boolean => {
      for (let t = 0; t < m.indices.length; t += 3) {
        const side = (i: number, j: number): number =>
          (at(t + j, 1) - at(t + i, 1)) * (z - at(t + i, 2)) -
          (at(t + j, 2) - at(t + i, 2)) * (y - at(t + i, 1));
        const [a, b, c] = [side(0, 1), side(1, 2), side(2, 0)];
        const inside = (a > 0 && b > 0 && c > 0) || (a < 0 && b < 0 && c < 0);
        if (inside && Math.max(at(t, 0), at(t + 1, 0), at(t + 2, 0)) > lab[0]) return true;
      }
      return false;
    };
    const places = [0.008, 0.014, 0.02].flatMap((y) => [y * s, -y * s]);
    // (The lock falls away to the side: its middle is this much lower for each metre out.)
    const middle = (y: number): number => lab[2] + 0.002 * s - 0.45 * (Math.abs(y) - 0.008 * s);
    expect(places.filter((y) => !covered(y, middle(y)))).toEqual([]);
  });

  it('fails if the far beard is separate sausages (D464): one mass from jaw to jaw', () => {
    const men = head.map(MIDLINE.menton);
    const wide = Math.abs(head.map(LEFT.jawline)[1]) * 0.9;
    for (let y = -wide; y <= wide; y += 0.004 * s)
      expect([y, covers(y, men[2] - 0.004 * s)]).toEqual([y, true]);
  });

  it('fails if the far beard is an egg, a slab or a bib with tentacles (D478, D1414)', () => {
    const men = head.map(MIDLINE.menton);
    const [lab, sub] = [head.map(MIDLINE.labraleSup), head.map(MIDLINE.subnasale)];
    // It ends in points: 6 cm under the chin there are three or more with daylight between them.
    let runs = 0;
    let was = false;
    for (let y = -0.08 * s; y <= 0.08 * s; y += 0.001 * s) {
      const is = covers(y, men[2] - 0.075 * s);
      if (is && !was) runs++;
      was = is;
    }
    expect(runs).toBeGreaterThanOrEqual(3);
    // A moustache lies over the upper lip, a side each, in front of the skin.
    const skin = scalpOf(head).field;
    for (const side of [1, -1]) {
      const [y, z] = [side * 0.014 * s, (lab[2] + sub[2]) / 2];
      if (!far) throw new Error('no beard');
      const x = 1 - reach(far, [1, y, z], [-1, 0, 0]);
      expect(skin([x, y, z])).toBeGreaterThan(0.001 * s);
      expect(x).toBeGreaterThan(lab[0] - 0.01 * s);
    }
    // Value bands: the tips are lighter than the dark root mass along the jaw.
    const reds = Array.from(far?.colors ?? []).filter((_, i) => i % 3 === 0);
    expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(0.1);
  });

  it('fails if the mass under the lock-style cards is as light as the far hair (D463)', () => {
    const st = { cut: 'short', root, tip } as const;
    const red = (lod: number): number => {
      const c = hairSculpt(head, st, lod)?.mesh.colors ?? new Float32Array(3);
      let m = 0;
      for (let i = 0; i < c.length; i += 3) m += c[i] ?? 0;
      return m / (c.length / 3);
    };
    // LOD0/1: the root colour in shadow (gaps between the locks read as depth); the far LOD,
    // which has no cards, keeps the brighter mid tone.
    expect(red(1)).toBeLessThan(red(2) * 0.75);
  });
});

describe('hair roots', () => {
  it('lie on every sample of the field: its sign jumps at the edges of the skin', () => {
    const st = { cut: 'short', beard: 'full', root, tip } as const;
    const hair = hairSculpt(head, st, 1);
    // The style a bust's cards and guides are grown from, as it comes.
    const style = hair && faceCardStyle(head, st, hair, hair.field, Number.NEGATIVE_INFINITY);
    if (!style) throw new Error('no hair');
    const [layer] = style.layers;
    if (!layer) throw new Error('no layer');
    const { field, bounds, cell, comb, lipschitz } = style;
    const rooted = (slope: number | undefined) =>
      scalpGuides({
        field,
        bounds,
        cell,
        comb,
        ...(slope === undefined ? {} : { lipschitz: slope }),
        layer: { region: layer.region, density: 200, length: layer.length },
        segments: 1,
        rng: createRng(1),
      }).surface;
    // 1e6: no block is far enough to be skipped.
    const all = rooted(1e6);
    expect(rooted(lipschitz)).toEqual(all);
    // (A slope too small skips blocks the skin runs through: the bound is read, and matters.)
    expect(rooted(1)).not.toEqual(all);
  }, 300_000);
});

describe('scalp field', () => {
  it('is kept for the next LOD’s equal head, and measured anew for another', () => {
    const first = scalpOf(head);
    // Each LOD warps the base again: another object, the same points.
    expect(scalpOf(faceHead(dwarf, createRng(1)))).toBe(first);
    const old = faceHead({ ...dwarf, age: 1 }, createRng(1));
    const other = scalpOf(old);
    expect(other).not.toBe(first);
    expect(scalpOf(head)).not.toBe(other);
    // A point the two heads disagree on, asked again after the switch back.
    const p = head.map(MIDLINE.menton);
    expect(scalpOf(head).field(p)).toBe(first.field(p));
  });

  it('a head whose chin sits higher keeps less neck: it is measured anew', () => {
    const first = scalpOf(head);
    const up = (p: Vec3): Vec3 => {
      const q = head.map(p);
      return [q[0], q[1], q[2] + 0.04];
    };
    const short = scalpOf({ ...head, map: up });
    expect(short).not.toBe(first);
    // Eight centimetres under the chin the first head has a neck; this one was cut above it.
    const chin = head.map(MIDLINE.menton);
    const neck: Vec3 = [chin[0] - 0.05, 0, chin[2] - 0.08];
    expect(first.field(neck)).toBeLessThan(0.005);
    expect(short.field(neck)).toBeGreaterThan(0.02);
  });

  it('its box is not the caller’s to edit: it is every later build’s too', () => {
    const { box } = scalpOf(head);
    const low = box[0][2];
    expect(() => Object.assign(box, [[9, 9, 9]])).toThrow();
    expect(() => Object.assign(box[0], [9, 9, 9])).toThrow();
    expect(scalpOf(head).box[0][2]).toBe(low);
  });

  it('a head moved in place is another head', () => {
    const moved = faceHead(dwarf, createRng(1));
    const before = scalpOf(moved);
    moved.mesh.p[2] = (moved.mesh.p[2] ?? 0) + 0.01;
    expect(scalpOf(moved)).not.toBe(before);
  });

  it('fails on daylight through the beard from the side: hair hangs along the whole jaw', () => {
    const pog = head.map(MIDLINE.pogonion);
    const men = head.map(MIDLINE.menton);
    const jaw = head.map(LEFT.jawline);
    // With one lock at the chin and one at the jaw's angle, nothing hung between them.
    for (let k = 0.05; k <= 1; k += 0.05) {
      const p: Vec3 = [
        pog[0] - 0.012 * s + (jaw[0] - pog[0] + 0.012 * s) * k,
        Math.abs(jaw[1]) * 0.95 * dmath.sin((k * Math.PI) / 2),
        men[2] + (jaw[2] - men[2]) * k - 0.035 * s,
      ];
      expect([k.toFixed(2), body(p) < 0]).toEqual([k.toFixed(2), true]);
    }
  });
});
