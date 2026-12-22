// Whatever stands in the yard stands on ground. Failure first: pallets, poles, a tripod and the banners
// stood beside the plinth on nothing at all.

import { describe, expect, it } from 'bun:test';
import { compile, type Lod, type Mesh, type Vec3, worldMeshes } from '@developerz.ai/ts23d';
import { EARTH } from './apron.ts';
import { onPlinth, topAt } from './fall.ts';
import { HALF_X, HALF_Y, PLINTH_OUT } from './plan.ts';
import * as hall from './rts_barracks.ts';
import { PRESS } from './timber.ts';

const STATES = Object.values(hall).filter((a) => typeof a === 'object');

/** Feet outside the plinth (half a metre apart) and how many of them have no earth under them. */
function bare(lod: Lod, asset: (typeof STATES)[number], earth: string): [number, number] {
  const parts = [...worldMeshes(compile(asset, { lod }).parts)];
  const ground = parts.find(([name]) => name === earth)?.[1];
  const feet = new Map<string, readonly [number, number]>();
  for (const [name, m] of parts) {
    // (Its own stones and grass lie across the rim on purpose: rim.test.ts.)
    if (name === 'apron' || name === 'yard_litter') continue;
    for (let v = 0; v < m.positions.length; v += 3) {
      const [x, y, z] = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
      if (z < 0.05 && !onPlinth(x, y, -0.05))
        feet.set(`${Math.round(x * 2)},${Math.round(y * 2)}`, [x, y]);
    }
  }
  const hung = [...feet.values()].filter(([x, y]) => !ground || topAt(ground, x, y) === null);
  return [feet.size, hung.length];
}

/** The loose pieces of a mesh, each as its own corners. */
function pieces(m: Mesh): Vec3[][] {
  const n = m.positions.length / 3;
  const p = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  const root = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    let r = i;
    while (root[r] !== r) r = root[r] ?? r;
    root[i] = r;
    return r;
  };
  const join = (a: number, b: number): void => {
    root[find(a)] = find(b);
  };
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = p(i)
      .map((v) => Math.round(v * 2000))
      .join();
    join(i, seen.get(key) ?? i);
    seen.set(key, seen.get(key) ?? i);
  }
  for (let t = 0; t < m.indices.length; t += 3) {
    join(m.indices[t] ?? 0, m.indices[t + 1] ?? 0);
    join(m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0);
  }
  const out = new Map<number, Vec3[]>();
  for (let i = 0; i < n; i++) out.set(find(i), [...(out.get(find(i)) ?? []), p(i)]);
  return [...out.values()];
}

/** These lie on the broken slab and on the bank of grit; QA's connections hold them there. */
const ELSEWHERE = /^(apron|yard_litter|slab_chunks|debris_beams)$/;

/**
 * How far (m) the piece that stands highest over the earth does, of all that reach down to it outside the
 * plinth, and how many there are. `lift` raises everything but the earth (the failure case).
 */
function clearance(lod: Lod, asset: (typeof STATES)[number], lift = 0): [number, number] {
  const parts = [...worldMeshes(compile(asset, { lod }).parts)];
  const earth = parts.find(([name]) => name === 'apron')?.[1] as Mesh;
  let [count, worst] = [0, Number.NEGATIVE_INFINITY];
  for (const [name, m] of parts) {
    if (ELSEWHERE.test(name)) continue;
    for (const piece of pieces(m)) {
      if (Math.min(...piece.map((q) => q[2])) >= 0.05) continue;
      const over = piece
        .filter(([x, y]) => !onPlinth(x, y, -0.05))
        .map(([x, y, z]) => z + lift - (topAt(earth, x, y) ?? Number.NEGATIVE_INFINITY));
      if (!over.length) continue;
      count++;
      worst = Math.max(worst, Math.min(...over));
    }
  }
  return [count, worst];
}

describe('the yard', () => {
  it('sees what stands 4 cm over the earth it is above', () => {
    expect(clearance(0, hall.rts_barracks_scaffold, 0.04)[1]).toBeGreaterThan(0.02);
  });
  it('sees feet on nothing where there is no apron', () => {
    const [feet, hung] = bare(0, hall.rts_barracks_foundation, 'no such part');
    expect(hung).toBe(feet);
    expect(feet).toBeGreaterThan(20);
  });
  for (const asset of STATES)
    for (const lod of [0, 1, 2] as const)
      it(`${asset.name} LOD${lod}: everything outside the plinth stands on earth`, () => {
        const [feet, hung] = bare(lod, asset, 'apron');
        expect(feet).toBeGreaterThan(0);
        expect(hung).toBe(0);
        const [count, high] = clearance(lod, asset);
        expect(count).toBeGreaterThan(3);
        expect(high).toBeLessThan(0.02);
      }, 60_000);
  it('leaves no hole where the raid blew the corner off the slab', () => {
    // The corner's bite, a hand clear of its edge: ground, or a piece of the slab lying on it.
    const [px, py] = [HALF_X + PLINTH_OUT, HALF_Y + PLINTH_OUT];
    for (const lod of [0, 1, 2] as const) {
      const parts = [...worldMeshes(compile(hall.rts_barracks_foundation_damaged, { lod }).parts)];
      const earth = parts.find(([name]) => name === 'apron')?.[1] as Mesh;
      const plinth = parts.find(([name]) => name === 'plinth')?.[1] as Mesh;
      let open = 0;
      for (let x = px - 2.5; x < px; x += 0.1)
        for (let y = -py + 0.05; y < -py + 2.4; y += 0.1) {
          if (topAt(plinth, x, y) !== null) continue;
          open++;
          expect(topAt(earth, x, y)).not.toBeNull();
        }
      expect(open).toBeGreaterThan(50);
    }
  });
  it('carries the tarp the raid threw on it: the hem touches, the folds show', () => {
    for (const lod of [0, 1, 2] as const) {
      const parts = [...worldMeshes(compile(hall.rts_barracks_foundation_damaged, { lod }).parts)];
      const earth = parts.find(([name]) => name === 'apron')?.[1] as Mesh;
      const tarps = parts.find(([name]) => name === 'tarps')?.[1] as Mesh;
      const over: number[] = [];
      for (let v = 0; v < tarps.positions.length; v += 3) {
        const [x = 0, y = 0, z = 0] = tarps.positions.subarray(v, v + 3);
        if (x < HALF_X + 2 || y > -HALF_Y - 0.5) continue;
        over.push(z - (topAt(earth, x, y) ?? 0));
      }
      expect(over.length).toBeGreaterThan(8);
      // Its lowest third is hem: within a cloth's thickness of the earth, or tucked into it.
      const hem = over.sort((a, b) => a - b).slice(0, Math.floor(over.length / 3));
      expect([lod, Math.max(...hem) < 0.004]).toEqual([lod, true]);
      expect(Math.max(...over)).toBeGreaterThan(0.01);
      // Far it is nearly flat: a hem under the earth would take its border with it.
      if (lod === 2) expect(Math.min(...over)).toBeGreaterThan(-0.002);
    }
  }, 60_000);
  it('is low: a foot is bedded in it, never buried', () => {
    const earth = [...worldMeshes(compile(hall.rts_barracks, { lod: 0 }).parts)].find(
      ([name]) => name === 'apron',
    )?.[1] as Mesh;
    const z = Array.from(
      { length: earth.positions.length / 3 },
      (_, i) => earth.positions[i * 3 + 2] ?? 0,
    );
    expect(Math.max(...z)).toBeLessThan(EARTH * 1.3);
    expect(Math.min(...z)).toBeGreaterThanOrEqual(-PRESS);
  });
});
