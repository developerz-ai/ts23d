// Failure first: joints and lips finer than the mesh cell came out as a saw-tooth zipper, and the
// ground round the rocks was a disc of wind-ripple sand that read as planks.
import { describe, expect, it } from 'bun:test';
import { compile, createRng, dmath, type Mesh } from '@developerz.ai/ts23d';
import { assertLodSilhouette } from '@developerz.ai/ts23d/testing';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { boulders } from './boulders.ts';
import { apronReach } from './footing.ts';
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
  const c = compile(boulders, { lod: 0 });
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
      const c = compile(boulders, { lod });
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
      for (const { name, mesh } of compile(boulders, { lod }).parts)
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
  it('LOD2 keeps the outline of LOD0', () => {
    expect(assertLodSilhouette(boulders, 0.85)).toBeGreaterThanOrEqual(0.85);
  }, 60_000);
});

describe('the granite up close', () => {
  // A row of granite stood for 1.2 m: 26 texels a metre in the glTF's sheet, spots on dough.
  it('is painted with over 75 texels a metre', () => {
    const c = compile(boulders, { lod: 0 });
    for (let i = 0; i < 4; i++) {
      const m = c.parts.find((p) => p.name === `boulder_${i}`)?.mesh;
      if (!m) throw new Error(`no boulder_${i}`);
      expect(texelsPerMetre(m)).toBeGreaterThan(75);
    }
  });
});
