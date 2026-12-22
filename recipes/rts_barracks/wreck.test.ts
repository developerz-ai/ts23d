// Everything in a ruin lies on something. Failure first: scaffold poles leaned at places picked by eye
// and stopped short of the wall, and one wear pass painted charred beams as pale as fresh stone.

import { describe, expect, it } from 'bun:test';
import { boundsOf, compile, createRng, dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { onPlinth, topAt } from './fall.ts';
import { ARRIS, COURSE, HALF_X, PLINTH, TOWER, WALL_T } from './plan.ts';
import { rts_barracks_foundation_rubble } from './rts_barracks.ts';
import { leaningPole } from './timber.ts';
import { fallenLift, rubble, scaffoldWreck } from './wreck.ts';

const TOP = PLINTH + 5 * COURSE;
const FX = HALF_X + WALL_T / 2;

/** How far (m) an arris of the front wall at height `top` is from the nearest triangle crossing it, near y0. */
function clearOfArris(m: Mesh, y0: number, top = TOP): number {
  let best = Number.POSITIVE_INFINITY;
  const p = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => p(m.indices[t + k] ?? 0));
    for (let k = 0; k < 3; k++) {
      const [a, b] = [tri[k], tri[(k + 1) % 3]];
      if (!a || !b || Math.min(Math.abs(a[1] - y0), Math.abs(b[1] - y0)) > 0.2) continue;
      if (a[2] > top === b[2] > top) continue;
      const s = (top - a[2]) / (b[2] - a[2]);
      best = Math.min(best, Math.abs(a[0] + (b[0] - a[0]) * s - FX));
    }
  }
  return best;
}

describe('fallen scaffold', () => {
  const lift = (reach: number): Mesh =>
    fallenLift(0, [FX + 2, -6, 0], [FX + reach, -6, TOP], 1.5, 0.9, createRng(4));
  it('sees a lift that stops short of the wall', () => {
    expect(clearOfArris(lift(0.15), -6.75)).toBeGreaterThan(0.05);
  });
  it('both standards bear on the wall and run on past it', () => {
    for (const y of [-6.72, -5.28]) expect(clearOfArris(lift(0), y)).toBeLessThan(0.02);
    expect(boundsOf(lift(0)).max[2]).toBeGreaterThan(TOP + 0.4);
  });
});

describe('the scaffold wreck', () => {
  // Near, the blocks' arrises are chamfered: a steep pole meets the chamfer's lower edge.
  for (const [lod, edge] of [
    [0, TOP - ARRIS],
    [1, TOP],
    [2, TOP],
  ] as const)
    it(`LOD${lod}: the front lift's standards lie on the edge the wall really has`, () => {
      const m = scaffoldWreck(lod, createRng(4), TOP);
      for (const y of [-6.75, -5.25]) expect(clearOfArris(m, y, edge)).toBeLessThan(0.006);
    });
});

describe('what leans on the tower footing of a raided site', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: its foot on the ground beside the slab, its weight on the footing`, () => {
      const { parts } = compile(rts_barracks_foundation_rubble, { lod });
      const of = (n: string): Mesh => {
        const m = parts.find((p) => p.name === n)?.mesh;
        if (!m) throw new Error(`no ${n}`);
        return m;
      };
      const [wreck, footing] = [of('wreck'), of('tower_r')];
      expect(Math.abs(boundsOf(wreck).min[2])).toBeLessThan(0.02);
      for (let i = 0; i < wreck.positions.length; i += 3)
        expect(onPlinth(wreck.positions[i] ?? 0, wreck.positions[i + 1] ?? 0, 0)).toBe(false);
      // How far each thing's underside clears the stone, at its nearest: the pallet, then the baulks.
      const under = { ...wreck, positions: wreck.positions.map((v, k) => (k % 3 === 2 ? -v : v)) };
      for (const direction of lod === 2 ? [-48, -72] : [-48, -72, -79, -24]) {
        let clear = Infinity;
        for (const turn of [-1.5, 0, 1.5]) {
          const a = ((direction + turn) * Math.PI) / 180;
          for (let r = 1.6; r <= 2; r += 0.01) {
            const [x, y] = [TOWER.x + dmath.cos(a) * r, -TOWER.y + dmath.sin(a) * r];
            const [low, top] = [topAt(under, x, y), topAt(footing, x, y)];
            if (low !== null && top !== null) clear = Math.min(clear, -low - top);
          }
        }
        // On it, and biting in no deeper than a round footing takes from a flat board.
        expect([direction, clear < 0.02, clear > -0.05]).toEqual([direction, true, true]);
      }
    }, 60_000);
});

describe('a loose standard', () => {
  it('bears on the arris it leans over', () => {
    const p = leaningPole(0, [FX + 1.9, -6, 0], [FX, -6, TOP], 0.5, 0.065);
    expect(clearOfArris(p, -6)).toBeLessThan(0.02);
    expect(boundsOf(p).min[2]).toBeCloseTo(-0.015, 2);
  });
});

describe('rubble', () => {
  const heap = rubble(0, createRng(9), [0, 0, 0], [4, 6, 2.4], 70, 0);
  it('keeps the charred beams apart from the stones, and black', () => {
    if (!heap.beams) throw new Error('no beams');
    expect(Math.max(...heap.beams.colors)).toBeLessThan(0.1);
  });
  it('lays a stone on one that lies on the ground, never on one that is itself carried', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { tiers } = rubble(1, createRng(seed), [0, 0, 0], [1.2, 1.4, 2.4], 24, 0);
      expect(tiers.length).toBe(24);
      expect([seed, Math.max(...tiers)]).toEqual([seed, 1]);
    }
  });
  it('settles into heaps, never into cairns: wider than it is high', () => {
    const b = boundsOf(heap.stones);
    expect(b.max[2]).toBeLessThan(1.8);
    expect(dmath.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1])).toBeGreaterThan(b.max[2] * 4);
  });
  /** Corners of a stone, each once, lowest first. */
  const corners = (m: Mesh): Vec3[] => {
    const seen = new Map<string, Vec3>();
    for (let i = 0; i < m.positions.length; i += 3) {
      const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
      seen.set(p.map((v) => Math.round(v * 1e4)).join(), p);
    }
    return [...seen.values()].sort((a, b) => a[2] - b[2]);
  };
  it('a stone that counts as carried has a stone under its middle', () => {
    for (const lod of [0, 1, 2] as const)
      for (let seed = 1; seed <= 40; seed++) {
        const { laid } = rubble(lod, createRng(seed), [0, 0, 0], [1.2, 1.4, 2.4], 24, 0);
        const ground = laid.filter((l) => l.tier === 0);
        const air = laid.filter(
          (l) => l.tier === 1 && !ground.some((g) => topAt(g.mesh, l.x, l.y) !== null),
        );
        expect([lod, seed, air.length]).toEqual([lod, seed, 0]);
      }
  });
  it('LOD2: a stone has no underside, so none of its lower corners stands clear of the floor', () => {
    let worst = 0;
    for (let seed = 1; seed <= 40; seed++)
      for (const l of rubble(2, createRng(seed), [0, 0, 0], [4, 6, 2.4], 20, PLINTH).laid)
        if (l.tier === 0) worst = Math.max(worst, (corners(l.mesh)[3]?.[2] ?? 0) - PLINTH);
    expect(worst).toBeLessThan(0.001);
  });
});
