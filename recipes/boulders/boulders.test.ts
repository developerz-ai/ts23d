// Failure first: joints and lips finer than the mesh cell came out as a saw-tooth zipper, and the
// ground round the rocks was a disc of wind-ripple sand that read as planks.
import { describe, expect, it } from 'bun:test';
import {
  createRng,
  DEFAULT_SHEET,
  dmath,
  heightfield,
  type Mesh,
  sheetFor,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertLodSilhouette, compiled } from '@developerz.ai/ts23d/testing';
import { STRIP_INSET } from '../_lib/terrain/strip-inset.ts';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { boulders } from './boulders.ts';
import { crystalsOn } from './crystals.ts';
import { apronReach } from './footing.ts';
import { GRANITE } from './granite.ts';
import { rockShape, type Story } from './rock.ts';

/** Share of a mesh's edges that fold back on themselves (over 100°): a saw-tooth is full of them. */
function folded(m: Mesh): number {
  const P = m.positions;
  const face = (t: number): number[] => {
    const v = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    const at = (i: number, c: number): number => P[(v[i] ?? 0) + c] ?? 0;
    const [e, f] = [1, 2].map((i) => [0, 1, 2].map((c) => at(i, c) - at(0, c)));
    const n = [0, 1, 2].map((k) => {
      const [i, j] = [(k + 1) % 3, (k + 2) % 3];
      return (e?.[i] ?? 0) * (f?.[j] ?? 0) - (e?.[j] ?? 0) * (f?.[i] ?? 0);
    });
    const l = dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0) || 1;
    return n.map((x) => x / l);
  };
  const key = (i: number): string =>
    [0, 1, 2].map((c) => Math.round((P[(m.indices[i] ?? 0) * 3 + c] ?? 0) * 1e4)).join();
  const seen = new Map<string, number>();
  let [edges, bad] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const id = [key(t + k), key(t + ((k + 1) % 3))].sort().join('|');
      const other = seen.get(id);
      if (other === undefined) {
        seen.set(id, t);
        continue;
      }
      const [a, b] = [face(t), face(other)];
      edges++;
      if (a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0) < -0.17) bad++;
    }
  return bad / edges;
}

describe('boulders', () => {
  const c = compiled(boulders, 0);
  for (let i = 0; i < 4; i++)
    it(`boulder_${i} has no saw-tooth edges`, () => {
      const m = c.parts.find((p) => p.name === `boulder_${i}`)?.mesh;
      if (!m) throw new Error('no rock');
      expect(folded(m)).toBeLessThan(0.002);
    });
});

describe('rock shapes', () => {
  for (const story of ['split', 'slab', 'core', 'halves'] as Story[])
    it(`${story}: solid at its heart, open above, joints only inside the rock's reach`, () => {
      const s = rockShape(createRng(1), story, 1, 0.04);
      expect(s.field([0.15, 0.05, 0.1])).toBeLessThan(0);
      expect(s.field([0, 0, 3])).toBeGreaterThan(0);
      for (const p of [
        [0.1, 0.2, 0.3],
        [-0.4, 0, 0.5],
      ] as const) {
        expect(s.joint(p)).toBeGreaterThanOrEqual(0);
        expect(s.joint(p)).toBeLessThanOrEqual(1);
      }
    });
});

describe('the apron', () => {
  // As a ring it left the bare floor showing wherever a rock is slimmer than its box.
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: closed under the rock, no hole beside its foot`, () => {
      const c = compiled(boulders, lod);
      for (let i = 0; i < 4; i++) {
        const m = c.parts.find((p) => p.name === `soil_${i}`)?.mesh;
        if (!m) throw new Error('no soil');
        // A disc of soil has one border: its outer edge. Count the loops of unshared edges.
        const at = (k: number): string =>
          [0, 1, 2].map((x) => (m.positions[(m.indices[k] ?? 0) * 3 + x] ?? 0).toFixed(4)).join();
        const next = new Map<string, string>();
        for (let t = 0; t < m.indices.length; t += 3)
          for (let k = 0; k < 3; k++) {
            const [a, b] = [at(t + k), at(t + ((k + 1) % 3))];
            if (next.get(`${b}|${a}`) !== undefined) next.delete(`${b}|${a}`);
            else next.set(`${a}|${b}`, b);
          }
        const step = new Map([...next].map(([e, b]) => [e.split('|')[0] ?? '', b]));
        // The apron runs out at the floor all round: a missing outer triangle leaves one border too, but
        // that one climbs to the row inside it.
        expect(step.size).toBe([44, 22, 12][lod] ?? 0);
        for (const p of step.keys()) expect(Number(p.split(',')[2])).toBeLessThan(0.0015);
        let loops = 0;
        while (step.size > 0) {
          let p: string | undefined = [...step.keys()][0];
          while (p !== undefined && step.has(p)) {
            const q: string | undefined = step.get(p);
            step.delete(p);
            p = q;
          }
          loops++;
        }
        expect(loops).toBe(1);
      }
    });

  it('is what the set stands on: no blade of grass hangs under the floor', () => {
    for (const lod of [0, 1, 2] as const)
      for (const { name, mesh } of compiled(boulders, lod).parts)
        for (let i = 2; i < (mesh?.positions.length ?? 0); i += 3)
          if ((mesh?.positions[i] ?? 0) < -1e-6)
            throw new Error(`${name} LOD${lod} is under z = 0`);
  });

  it('runs out to a ragged edge, never under the rock', () => {
    const reach = apronReach(createRng(3));
    const r = Array.from({ length: 72 }, (_, k) => reach((k / 72) * 2 * Math.PI));
    expect(Math.min(...r)).toBeGreaterThan(0.05);
    expect(Math.max(...r) / Math.min(...r)).toBeGreaterThan(1.6);
  });
});

describe('the far set', () => {
  // Failure first: with cells of 19 cm the split closed, the slab was a bun and the outline held to 0.88.
  it('LOD2 keeps the outline of LOD0', () => {
    expect(assertLodSilhouette(boulders, 0.89)).toBeGreaterThanOrEqual(0.89);
  }, 120_000);
});

describe('the granite up close', () => {
  // A row of granite stood for 1.2 m: 26 texels a metre in the glTF's sheet, spots on dough.
  it('is painted with over 75 texels a metre', () => {
    const c = compiled(boulders, 0);
    for (let i = 0; i < 4; i++) {
      const m = c.parts.find((p) => p.name === `boulder_${i}`)?.mesh;
      if (!m) throw new Error(`no boulder_${i}`);
      expect(texelsPerMetre(m)).toBeGreaterThan(75);
    }
  });
});

describe('the granite on its strip', () => {
  // Failure first: washes of 19 cm and pits of 11 cm lay on a row 22 cm wide, and where one ribbon of it
  // ends and the next begins they were cut off along straight lines.
  it('holds nothing as wide as a ribbon: two places on it are one tone but for the crystals', () => {
    const SIZE = 2048;
    const sheet = sheetFor(compiled(boulders, 0), { ...DEFAULT_SHEET, size: SIZE });
    const r = stripRect(GRANITE);
    const high = Math.round((r.v1 - r.v0) * SIZE);
    const rim = Math.ceil(high * STRIP_INSET);
    const y0 = Math.round(r.v0 * SIZE) + rim;
    // Patches of ten texels, a centimetre each.
    const PATCH = 10;
    const tones: number[] = [];
    for (let y = 0; y + PATCH <= high - 2 * rim; y += PATCH)
      for (let x = 0; x + PATCH <= SIZE; x += PATCH) {
        let sum = 0;
        for (let j = 0; j < PATCH; j++)
          for (let i = 0; i < PATCH; i++)
            sum += sheet.albedo[((y0 + y + j) * SIZE + x + i) * 4 + 1] ?? 0;
        tones.push(sum / (PATCH * PATCH));
      }
    const mean = tones.reduce((s, v) => s + v, 0) / tones.length;
    const off = Math.sqrt(tones.reduce((s, v) => s + (v - mean) * (v - mean), 0) / tones.length);
    expect(tones.length).toBeGreaterThan(300);
    expect(off / mean).toBeLessThan(0.018);
  }, 120_000);

  // Failure first: the crystals one sees were on the strip, and had their other halves a ribbon away: the
  // stone was ruled with straight cuts, fainter only where the whole pattern was.
  it('is a quiet ground: what the eye follows are the crystals that lie on it, three times as strong', () => {
    const SIZE = 2048;
    const c = compiled(boulders, 0);
    const sheet = sheetFor(c, { ...DEFAULT_SHEET, size: SIZE });
    const r = stripRect(GRANITE);
    const high = Math.round((r.v1 - r.v0) * SIZE);
    const rim = Math.ceil(high * STRIP_INSET);
    const y0 = Math.round(r.v0 * SIZE) + rim;
    const tones: number[] = [];
    for (let y = 0; y < high - 2 * rim; y++)
      for (let x = 0; x < SIZE; x++) tones.push(sheet.albedo[((y0 + y) * SIZE + x) * 4 + 1] ?? 0);
    const mean = tones.reduce((s, v) => s + v, 0) / tones.length;
    const ground =
      Math.sqrt(tones.reduce((s, v) => s + (v - mean) * (v - mean), 0) / tones.length) / mean;
    expect(ground).toBeLessThan(0.05);
    // A crystal is its four corners in one tone, off the ground it was given.
    const stone = heightfield({
      rect: [-1, -1, 1, 1],
      cells: [4, 4],
      height: () => 0.5,
      color: [0.4, 0.36, 0.3],
    });
    const laid = crystalsOn(stone, createRng(1), 300);
    let apart = 0;
    for (let v = 0; v < laid.colors.length; v += 3)
      apart += Math.abs((laid.colors[v + 1] ?? 0) / 0.36 - 1);
    // (The sheet's bytes are not linear light: a step in them is about twice as large in it.)
    expect(apart / (laid.colors.length / 3)).toBeGreaterThan(3 * 2 * ground);
  }, 120_000);
});

describe('the crystals on the stone', () => {
  const flat = heightfield({
    rect: [-1, -1, 1, 1],
    cells: [20, 20],
    height: () => 0.5,
    color: [0.4, 0.36, 0.3],
  });
  it('lie whole on it, under a millimetre proud, looking out, small and as many as asked for', () => {
    const m = crystalsOn(flat, createRng(2), 400);
    expect(m.indices.length / 6).toBeWithin(395, 406);
    for (let v = 0; v < m.positions.length / 3; v++) {
      expect((m.positions[v * 3 + 2] ?? 0) - 0.5).toBeWithin(0.0001, 0.001);
      expect(m.normals[v * 3 + 2]).toBeCloseTo(1, 6);
    }
    for (let q = 0; q < m.positions.length; q += 12) {
      const xs = [0, 3, 6, 9].map((k) => m.positions[q + k] ?? 0);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.04);
    }
  });
  // Failure first: sheared rectangles of nearly one size, strewn on the stone like confetti.
  it('are of all sizes, the small ones many, and no two sides of one alike', () => {
    const m = crystalsOn(flat, createRng(2), 400);
    const at = (v: number): Vec3 => [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    const long: number[] = [];
    let cut = 0;
    for (let v = 0; v < m.positions.length / 3; v += 4) {
      const [a, b, c, d] = [at(v), at(v + 1), at(v + 2), at(v + 3)];
      const size = Math.max(
        dmath.hypot(a[0] - c[0], a[1] - c[1]),
        dmath.hypot(b[0] - d[0], b[1] - d[1]),
      );
      long.push(size);
      // Nothing for a rectangle or any other figure whose opposite sides are the same.
      if (dmath.hypot(a[0] + c[0] - b[0] - d[0], a[1] + c[1] - b[1] - d[1]) < 0.03 * size) cut++;
    }
    long.sort((a, b) => a - b);
    expect(cut / long.length).toBeLessThan(0.1);
    expect(long[Math.floor(long.length / 2)] ?? 1).toBeLessThan(0.4 * (long.at(-1) ?? 0));
  });
  it('spare moss, and the foot that stands in the soil', () => {
    const moss = { ...flat, colors: flat.colors.map((_, i) => [0.2, 0.3, 0.1][i % 3] ?? 0) };
    expect(crystalsOn(moss, createRng(2), 400).indices.length).toBe(0);
    const low = { ...flat, positions: flat.positions.map((x, i) => (i % 3 === 2 ? 0.05 : x)) };
    expect(crystalsOn(low, createRng(2), 400).indices.length).toBe(0);
  });
});
