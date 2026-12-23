// Failure first: a far wood of separate stands was a scatter of loose dark triangles.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, type TerrainGrid } from '@developerz.ai/ts23d';
import { canopy } from './canopy.ts';
import { type CanopyOptions, type Node, offWater, rounded, type Tri } from './canopy-lattice.ts';
import { pieceSizes } from './pieces.ts';

const grid: TerrainGrid = {
  nx: 2,
  ny: 2,
  rect: [-1000, -1000, 1000, 1000],
  z: new Float64Array(4),
};
/** A round wood, 500 m in radius, with a meadow 160 m wide through the middle. */
const forest = (x: number, y: number): number =>
  dmath.hypot(x, y) < 500 && Math.abs(x) > 80 ? 1 : 0;
/** Ground with a sharp ridge across the wood. */
const ground = (_: number, y: number): number => 60 * Math.max(0, 1 - Math.abs(y) / 60);
const wood = canopy({
  grid,
  ground,
  forest,
  triangles: 600,
  tall: [14, 42],
  color: [0.1, 0.2, 0.1],
  rng: createRng(5),
});

/** Height of the mesh over (x, y), or −∞ where it is open. */
function over(m: Mesh, x: number, y: number): number {
  let top = -Infinity;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    const at = (v: number | undefined, k: number): number => m.positions[(v ?? 0) + k] ?? 0;
    const [ax, ay, bx, by, cx, cy] = [at(a, 0), at(a, 1), at(b, 0), at(b, 1), at(c, 0), at(c, 1)];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area < 1) continue;
    const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
    const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    top = Math.max(top, u * at(a, 2) + v * at(b, 2) + (1 - u - v) * at(c, 2));
  }
  return top;
}

describe('canopy', () => {
  it('is one continuous surface to a wood, inside its triangles', () => {
    // Two halves, the meadow between them.
    expect(pieceSizes(wood)).toHaveLength(2);
    expect(wood.indices.length / 3).toBeLessThanOrEqual(600);
    // Only the skirt's foot is open, and that is in the ground.
    const edges = new Map<string, number[]>();
    const key = (v: number): string =>
      [0, 1, 2].map((c) => Math.round((wood.positions[v * 3 + c] ?? 0) * 1e3)).join();
    for (let t = 0; t < wood.indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [wood.indices[t + k] ?? 0, wood.indices[t + ((k + 1) % 3)] ?? 0];
        const id = [key(a), key(b)].sort().join('|');
        edges.set(id, [...(edges.get(id) ?? []), a, b]);
      }
    for (const ends of edges.values())
      if (ends.length === 2)
        for (const v of ends) {
          const [x, y, z] = [0, 1, 2].map((c) => wood.positions[v * 3 + c] ?? 0);
          expect(z ?? 0).toBeLessThan(ground(x ?? 0, y ?? 0));
        }
  });

  it('covers the wood, the ridge in it too, and leaves the meadow open', () => {
    let [covered, all] = [0, 0];
    for (let x = -480; x <= 480; x += 40)
      for (let y = -480; y <= 480; y += 20) {
        const h = over(wood, x, y);
        if (Math.abs(x) < 40) expect(h).toBe(-Infinity);
        if (dmath.hypot(x, y) > 400 || Math.abs(x) < 160) continue;
        all++;
        if (h > ground(x, y)) covered++;
      }
    expect(covered / all).toBeGreaterThan(0.97);
  });

  it('spends its triangles, on a tile full of wood and on one with a copse', () => {
    // It looks for its lattice from a coarse one, found by the wood's area: too coarse, and most of the
    // triangles were left over.
    for (const reach of [250, 700, 2000]) {
      const m = canopy({
        grid,
        ground: () => 0,
        forest: (x, y) => (dmath.hypot(x, y) < reach ? 1 : 0),
        triangles: 600,
        tall: [14, 42],
        color: [0.1, 0.2, 0.1],
        rng: createRng(5),
      });
      expect(m.indices.length / 3).toBeLessThanOrEqual(600);
      expect(m.indices.length / 3).toBeGreaterThan(500);
    }
  });

  it('leaves a river in sight that is narrower than its lattice', () => {
    // Failure first: both banks were wood, so the canopy closed over 14 m of water between two nodes.
    const bend = (x: number, y: number): number => Math.abs(y - 60 * dmath.sin(x / 150)) - 7;
    const o = {
      grid,
      ground: () => 0,
      forest: (x: number, y: number): number => (dmath.hypot(x, y) < 700 ? 1 : 0),
      triangles: 600,
      tall: [14, 42],
      color: [0.1, 0.2, 0.1],
    } as const;
    const covered = (m: Mesh): number => {
      let n = 0;
      for (let x = -600; x <= 600; x += 10)
        if (over(m, x, 60 * dmath.sin(x / 150)) > -Infinity) n++;
      return n / 121;
    };
    expect(covered(canopy({ ...o, rng: createRng(5) }))).toBeGreaterThan(0.9);
    const open = canopy({ ...o, banks: bend, rng: createRng(5) });
    expect(covered(open)).toBe(0);
    // It is still a wood on either side.
    let wooded = 0;
    for (let x = -400; x <= 400; x += 40)
      for (const y of [-250, 250]) if (over(open, x, y) > 0) wooded++;
    expect(wooded / 42).toBeGreaterThan(0.95);
  });

  it('leaves it in sight on a tile so large that its triangles are half a kilometre long', () => {
    // Failure first: each side was looked at in six places, and a river of 14 m ran between them.
    const r = 5000;
    const banks = (x: number, y: number): number => Math.abs(y - 0.3 * x) / 1.044 - 7;
    const m = canopy({
      grid: { ...grid, rect: [-r, -r, r, r] },
      ground: () => 0,
      forest: () => 1,
      banks,
      triangles: 600,
      tall: [14, 42],
      color: [0.1, 0.2, 0.1],
      rng: createRng(5),
    });
    let covered = 0;
    for (let x = -r + 5; x < r; x += 10) if (over(m, x, 0.3 * x) > -Infinity) covered++;
    expect(covered).toBe(0);
    expect(m.indices.length / 3).toBeGreaterThan(300);
  });

  it('finds the one dry island of a drowned wood, however coarse it starts', () => {
    // By the area of the wood the search began at a pitch of a kilometre, and no node stood on it.
    const m = canopy({
      grid: { ...grid, rect: [-5000, -5000, 5000, 5000] },
      ground: () => 0,
      forest: () => 1,
      banks: (x, y) => 110 - dmath.hypot(x, y + 4850),
      triangles: 600,
      tall: [14, 24],
      color: [0.1, 0.2, 0.1],
      rng: createRng(5),
    });
    const n = m.indices.length / 3;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(600);
  }, 120_000);

  it('is nothing at all for no triangles', () => {
    // Failure first: it looked for a lattice coarse enough for ever.
    for (const triangles of [0, -1]) {
      const m = canopy({
        grid,
        ground: () => 0,
        forest: () => 1,
        triangles,
        tall: [14, 42],
        color: [0.1, 0.2, 0.1],
        rng: createRng(5),
      });
      expect(m.indices.length).toBe(0);
    }
  });

  it('has its skirt in the ground all along, under a gully between two feet too', () => {
    // Failure first: only the ends were buried, 4 m deep, and over a gully 30 m deep the wall hung in the air.
    const gully = (x: number, y: number): number =>
      -30 * Math.max(0, 1 - Math.abs(x + 0.4 * y - 30) / 12);
    const m = canopy({
      grid,
      ground: gully,
      forest: (x, y) => (dmath.hypot(x, y) < 700 ? 1 : 0),
      triangles: 400,
      tall: [14, 42],
      color: [0.1, 0.2, 0.1],
      rng: createRng(5),
    });
    const at = (v: number, c: number): number => m.positions[v * 3 + c] ?? 0;
    const sides = new Map<string, [number, number]>();
    const key = (v: number): string => [0, 1, 2].map((c) => Math.round(at(v, c) * 1e3)).join();
    for (let t = 0; t < m.indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [m.indices[t + k] ?? 0, m.indices[t + ((k + 1) % 3)] ?? 0];
        const id = [key(a), key(b)].sort().join('|');
        if (sides.has(id)) sides.delete(id);
        else sides.set(id, [a, b]);
      }
    let crossed = 0;
    for (const [a, b] of sides.values()) {
      for (let i = 0; i <= 40; i++) {
        const [x, y, z] = [0, 1, 2].map((c) => at(a, c) + ((at(b, c) - at(a, c)) * i) / 40);
        const g = gully(x ?? 0, y ?? 0);
        if (g < -20) crossed++;
        expect(z ?? 0).toBeLessThan(g);
      }
    }
    expect(crossed).toBeGreaterThan(5);
  });

  describe('the edge of a round wood', () => {
    const disc = (banks?: (x: number, y: number) => number): Mesh =>
      canopy({
        grid,
        ground: () => 0,
        forest: (x, y) => (dmath.hypot(x, y) < 600 ? 1 : 0),
        ...(banks ? { banks } : {}),
        triangles: 600,
        tall: [14, 42],
        color: [0.1, 0.2, 0.1],
        rng: createRng(5),
      });
    const at = (m: Mesh, v: number, c: number): number => m.positions[v * 3 + c] ?? 0;
    /** The sides of one triangle only: the foot of the edge, as it runs round. */
    const foot = (m: Mesh): (readonly [number, number])[] => {
      const key = (v: number): string => [0, 1, 2].map((c) => Math.round(at(m, v, c) * 1e3)).join();
      const sides = new Map<string, readonly [number, number] | undefined>();
      for (let t = 0; t < m.indices.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const [a, b] = [m.indices[t + k] ?? 0, m.indices[t + ((k + 1) % 3)] ?? 0];
          const id = [key(a), key(b)].sort().join('|');
          sides.set(id, sides.has(id) ? undefined : [a, b]);
        }
      return [...sides.values()].flatMap((e) => (e ? [e] : []));
    };

    it('slopes to the ground: no wall stands round it', () => {
      // Failure first: the edge was upright, and every wood a slab that lay on the land.
      const m = disc();
      const feet = new Set(foot(m).flat());
      let [walls, faces] = [0, 0];
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
        if (!v.some((k) => feet.has(k))) continue;
        const [a = 0, b = 0, c = 0] = v;
        const e = (p: number, k: number): number => at(m, p, k) - at(m, a, k);
        const n = [0, 1, 2].map(
          (k) => e(b, (k + 1) % 3) * e(c, (k + 2) % 3) - e(b, (k + 2) % 3) * e(c, (k + 1) % 3),
        );
        faces++;
        // Steeper than 60°.
        if ((n[2] ?? 0) < 0.5 * dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0)) walls++;
      }
      expect(faces).toBeGreaterThan(40);
      expect(walls).toBe(0);
    });

    it('goes round it in a curve, not in steps', () => {
      // Failure first: it followed the lattice, and turned three times as much as the wood does.
      const m = disc();
      const next = new Map(
        foot(m).map(([a, b]) => [[at(m, a, 0), at(m, a, 1)].join(), [a, b] as const]),
      );
      const way = (v: readonly [number, number]): number =>
        dmath.atan2(at(m, v[1], 1) - at(m, v[0], 1), at(m, v[1], 0) - at(m, v[0], 0));
      let turned = 0;
      for (const side of next.values()) {
        const after = next.get([at(m, side[1], 0), at(m, side[1], 1)].join());
        if (!after) throw new Error('the edge is not closed');
        const d = (way(after) - way(side)) / (2 * Math.PI);
        turned += Math.abs(d - Math.round(d));
      }
      expect(turned).toBeLessThan(1.35);
    });

    it('comes no nearer to water than half as far as its last crowns', () => {
      // Sloped out as far as anywhere, it lay in the river at a bend.
      const banks = (x: number, y: number): number => Math.abs(y - 60 * dmath.sin(x / 150)) - 7;
      const m = disc(banks);
      for (const v of foot(m).flat()) expect(banks(at(m, v, 0), at(m, v, 1))).toBeGreaterThan(4);
    });
  });

  it('is bumpy: its crowns stand at uneven heights over level ground', () => {
    const tall: number[] = [];
    for (let x = 160; x <= 400; x += 30) tall.push(over(wood, x, 150));
    // (A hole is no low crown: it would pass for a drop without end.)
    for (const h of tall) expect(Number.isFinite(h)).toBe(true);
    expect(Math.max(...tall) - Math.min(...tall)).toBeGreaterThan(8);
  });
});

describe('rounded', () => {
  /** A wood of twelve triangles round (0, 0), two of its corners drawn in: one for a pond, one for nothing. */
  const pond = { x: 0, y: 165, r: 40 } as const;
  const node = (id: string, x: number, y: number): Node => ({
    x,
    y,
    wood: 0,
    id,
    tall: 14,
    tone: 1,
  });
  const ring = Array.from({ length: 12 }, (_, k): Node => {
    const r = k === 0 || k === 6 ? 90 : 200;
    return node(`${k}`, r * dmath.sin((-k * Math.PI) / 6), r * dmath.cos((k * Math.PI) / 6));
  });
  const middle = node('middle', 0, 0);
  const wood = ring.map((a, k): Tri => [middle, a, ring[(k + 1) % 12] ?? a]);
  const o: CanopyOptions = {
    grid,
    ground: () => 0,
    forest: () => 1,
    banks: (x, y) => dmath.hypot(x - pond.x, y - pond.y) - pond.r,
    triangles: 600,
    tall: [14, 42],
    color: [0.1, 0.2, 0.1],
    rng: createRng(5),
  };
  const corner = (tris: readonly Tri[], id: string): Node => {
    const n = tris.flat().find((q) => q.id === id);
    if (!n) throw new Error(`no corner ${id}`);
    return n;
  };

  it('draws a corner out that stands back for nothing, and leaves one that makes room for a pond', () => {
    expect(wood.every((t) => offWater(o, t))).toBe(true);
    const out = rounded(o, wood);
    expect(corner(out, '6').y).toBeLessThan(-120);
    expect(out.every((t) => offWater(o, t))).toBe(true);
    const dry = rounded({ ...o, banks: () => Infinity }, wood);
    expect(corner(dry, '0').y).toBeGreaterThan(120);
  });

  it('turns no triangle over, and leaves the middle of a wood alone', () => {
    // A corner between its neighbours is drawn in, here past a node close behind it.
    const near = node('near', 188, 0);
    const full = Array.from(
      { length: 12 },
      (_, k): Node =>
        node(`${k}`, 200 * dmath.sin((-k * Math.PI) / 6), 200 * dmath.cos((k * Math.PI) / 6)),
    );
    const lop = full.map((a, k): Tri => [near, a, full[(k + 1) % 12] ?? a]);
    for (const tris of [rounded(o, wood), rounded({ ...o, banks: () => Infinity }, lop)])
      for (const [a, b, c] of tris)
        expect((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)).toBeGreaterThan(1);
    expect(corner(rounded(o, wood), 'middle')).toEqual(middle);
  });
});
