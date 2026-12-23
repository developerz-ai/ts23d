// One blow, not a pattern. Failure first: a damaged hall had three round holes in three walls, courses
// missing at random under a whole gable, stones strewn evenly round a point, sawn block ends as weathered
// as the wall, and grey slates sprinkled one by one over the roof.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, lathe, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { BLAST, BREACH_X, roofGap } from './blow.ts';
import { topAt } from './fall.ts';
import { mound } from './mound.ts';
import { COLS, HALF_X, ROWS, TOWER, wallCells } from './plan.ts';
import { PITCH, RIDGE, rafters } from './roof.ts';
import * as hall from './rts_barracks.ts';
import { coneSlates, slateTones } from './slate-tone.ts';
import { ashlar } from './stone.ts';
import { rubble } from './wreck.ts';

/** Courses standing from the plinth, column by column along the −Y wall, and blocks missing elsewhere. */
function plan(seed: number): { readonly right: number[]; readonly elsewhere: number } {
  const list = wallCells('complete', 'damaged', createRng(seed));
  // The gate's bays lack the doorway's own cells: every bay is held against the hall before the blow.
  const whole = wallCells('complete', 'intact', createRng(seed));
  const right: number[] = [];
  let elsewhere = 0;
  for (const b of list) {
    if (b.id.startsWith('right_'))
      for (let c = 0; c < COLS; c++) right.push(b.cells.filter((row) => row[c]).length);
    else {
      const was = whole.find((w) => w.id === b.id)?.cells.flat() ?? [];
      elsewhere += b.cells.flat().filter((on, i) => on !== was[i]).length;
    }
  }
  return { right, elsewhere };
}

describe('the breach', () => {
  for (const seed of [1, 5, 9])
    it(`seed ${seed}: one funnel, open to the eaves, and no other wall short of a stone`, () => {
      const { right, elsewhere } = plan(seed);
      expect(wallCells('complete', 'intact', createRng(seed)).some((b) => b.door)).toBe(true);
      expect(elsewhere).toBe(0);
      const low = right.indexOf(Math.min(...right));
      expect(right[low]).toBeLessThan(3);
      // Down to the lowest column and up again: courses step back along the joints.
      for (let i = 1; i < right.length; i++) {
        const step = (right[i] ?? 0) - (right[i - 1] ?? 0);
        expect([i, i <= low ? step <= 0 : step >= 0]).toEqual([i, true]);
      }
      expect(right[0]).toBe(ROWS);
      expect(right.at(-1)).toBe(ROWS);
    });
});

const partOf = (name: 'rts_barracks' | 'rts_barracks_damaged', part: string, lod: 0 | 2): Mesh => {
  const m = compiled(hall[name], lod).parts.find((p) => p.name === part)?.mesh;
  if (!m) throw new Error(`no ${part}`);
  return m;
};

describe('stone', () => {
  it('gives a block one tone however tall its band is: no seam along the diagonal of a side', () => {
    // The footing of a tower: one band from the ground to 0.9 m.
    const m = lathe({
      profile: [
        [1.8, 0],
        [1.8, 0.9],
      ],
      segments: 8,
      at: [0, 0, 0],
      color: [1, 1, 1],
      strip: 'concrete',
    });
    const laid = ashlar(m, [0, 0, 0], 1.8, 8, createRng(3));
    const sides = new Map<number, Set<number>>();
    for (let t = 0; t < laid.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => (laid.indices[t + k] ?? 0) * 3);
      const mean = (k: number) => ids.reduce((s, v) => s + (laid.positions[v + k] ?? 0), 0) / 3;
      const side = Math.floor((dmath.atan2(mean(1), mean(0)) / Math.PI + 1.5) * 4);
      sides.set(side, (sides.get(side) ?? new Set()).add(laid.colors[ids[0] ?? 0] ?? 0));
    }
    expect(sides.size).toBe(8);
    for (const tones of sides.values()) expect(tones.size).toBe(1);
  });
  it('has a crisp arris: the joint is far darker than the face beside it', () => {
    const m = partOf('rts_barracks', 'walls', 0);
    const value = (i: number): number => (m.colors[i * 3] ?? 0) + (m.colors[i * 3 + 1] ?? 0);
    // The chamfers: narrow faces leaning off the wall's own normal.
    let [sharp, all] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const n = m.normals[(ids[0] ?? 0) * 3] ?? 0;
      if (n < 0.6 || n > 0.8) continue;
      all++;
      const v = ids.map(value);
      if (Math.min(...v) < 0.72 * Math.max(...v)) sharp++;
    }
    expect(all).toBeGreaterThan(200);
    expect(sharp / all).toBeGreaterThan(0.9);
  }, 120_000);
});

describe('a round wall', () => {
  it('is laid of blocks, each its own stone: no course is one tone all round', () => {
    const m = partOf('rts_barracks', 'tower_l', 0);
    // Tones on the drum's face between two bed joints, halfway up.
    const seen = new Set<number>();
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = m.positions.slice(i, i + 3);
      if (Math.abs(dmath.hypot(x - TOWER.x, y - TOWER.y) - TOWER.r) > 0.02) continue;
      if (z < 4.01 || z > 4.49) continue;
      seen.add(Math.round((m.colors[i] ?? 0) * 40));
    }
    expect(seen.size).toBeGreaterThan(6);
  }, 120_000);
  it('and no block changes its tone across a flat side of the drum', () => {
    const drum = lathe({
      profile: [
        [1.8, 1],
        [1.8, 1.47],
        [1.775, 1.5],
        [1.8, 1.52],
        [1.8, 2],
      ],
      segments: 22,
      color: [1, 1, 1],
    });
    const m = ashlar(drum, [0, 0, 0], 1.8, 22, createRng(1));
    const side = new Map<string, Set<number>>();
    for (let t = 0; t < m.indices.length; t += 3) {
      const ps = [0, 1, 2].map((k) => {
        const v = (m.indices[t + k] ?? 0) * 3;
        return [...m.positions.slice(v, v + 3), m.colors[v] ?? 0] as [
          number,
          number,
          number,
          number,
        ];
      });
      const mean = (k: 0 | 1 | 2): number => ps.reduce((n, p) => n + p[k], 0) / 3;
      if (mean(2) < 1.03 || mean(2) > 1.45) continue;
      const turn = dmath.atan2(mean(1), mean(0)) / (2 * Math.PI) + 1.25;
      const key = String(Math.floor((turn % 1) * 22));
      side.set(
        key,
        (side.get(key) ?? new Set()).add(Math.round(Math.max(...ps.map((p) => p[3])) * 1e4)),
      );
    }
    expect(side.size).toBe(22);
    for (const [k, tones] of side) expect([k, tones.size]).toEqual([k, 1]);
  });
});

describe('a slate of a cone', () => {
  it('has one tone over both its triangles', () => {
    const rings = [0, 0.8, 1.6];
    const cone = lathe({
      profile: [
        [2, 0],
        [1.4, 0.8],
        [0.7, 1.6],
        [0, 2.6],
      ],
      segments: 22,
      color: [1, 1, 1],
    });
    const m = coneSlates(cone, [0, 0, 0], 22, [...rings, 2.6], createRng(3));
    const tones = new Map<string, Set<number>>();
    for (let t = 0; t < m.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
      const mean = (k: number): number =>
        ids.reduce((n, v) => n + (m.positions[v + k] ?? 0), 0) / 3;
      // The top course is a fan of single triangles; the underside is no slate.
      if (mean(2) < 0.01 || mean(2) > 1.6) continue;
      const turn = dmath.atan2(mean(1), mean(0)) / (2 * Math.PI) + 1.25;
      const key = `${mean(2) < 0.8 ? 0 : 1},${Math.floor((turn % 1) * 22)}`;
      const top = Math.max(...ids.map((v) => m.colors[v] ?? 0));
      tones.set(key, (tones.get(key) ?? new Set()).add(Math.round(top * 1e4)));
    }
    expect(tones.size).toBe(44);
    expect([...tones].filter(([, s]) => s.size > 1).length).toBe(0);
  });
});

describe('mended slates', () => {
  /** Share of the mended slates of a slope with another one right beside them. */
  const gathered = (seed: number): { readonly share: number; readonly together: number } => {
    const tone = slateTones(createRng(seed));
    const odd = (c: Vec3): boolean => c[1] > 0.25 * c[0] && c[1] < c[0] * 0.9;
    const grid = Array.from({ length: 14 }, (_, k) =>
      Array.from({ length: 22 }, (_, i) => odd(tone(0.25 + i * 0.5, 0.42 * (k + 1), 9, 1))),
    );
    let [n, near] = [0, 0];
    grid.forEach((row, k) => {
      row.forEach((on, i) => {
        if (!on) return;
        n++;
        if (row[i - 1] || row[i + 1] || grid[k - 1]?.[i] || grid[k + 1]?.[i]) near++;
      });
    });
    return { share: n / (14 * 22), together: near / Math.max(1, n) };
  };
  for (const seed of [1, 2, 3, 4])
    it(`seed ${seed}: lie in patches where a roofer worked, not one by one`, () => {
      const { share, together } = gathered(seed);
      expect(share).toBeGreaterThan(0.02);
      expect(share).toBeLessThan(0.16);
      expect(together).toBeGreaterThan(0.75);
    });
  it('a few are still there from far', () => {
    const m = partOf('rts_barracks', 'roof_l', 2);
    let odd = 0;
    for (let i = 0; i < m.colors.length; i += 3)
      if ((m.colors[i + 1] ?? 0) > 0.25 * (m.colors[i] ?? 0)) odd++;
    expect(odd).toBeGreaterThan(3);
  }, 120_000);
});

describe('the stones that flew', () => {
  const [hx, hy] = BLAST.foot;
  const fan = { way: BLAST.way, open: BLAST.open, reach: 2.9 };
  const heap = (thrown: boolean, seed: number) =>
    rubble(
      1,
      createRng(seed),
      [hx, hy, 0],
      [1.6, 0.8, 0.9],
      40,
      0,
      undefined,
      thrown ? fan : undefined,
    );
  type Stones = ReturnType<typeof heap>['laid'];
  /** The bottom layer, 62 % of a heap: what lies on it settled there, it was not thrown. */
  const bottom = (laid: Stones): Stones => laid.slice(0, Math.ceil(laid.length * 0.62));
  /** Mean size of the nearer half of a heap's stones over that of the further half. */
  const falloff = (laid: Stones): number => {
    const far = bottom(laid)
      .map((l) => ({ s: l.s, d: dmath.hypot(l.x - hx, l.y - hy) }))
      .sort((a, b) => a.d - b.d);
    const mean = (xs: typeof far): number => xs.reduce((n, x) => n + x.s, 0) / xs.length;
    return mean(far.slice(0, far.length / 2)) / mean(far.slice(far.length / 2));
  };
  /** Share of the stones on the yard's side of the breach's foot, not back against the wall. */
  const ahead = (laid: Stones): number =>
    bottom(laid).filter((l) => l.y < hy + 0.35).length / bottom(laid).length;

  it('a heap that was only dropped lies all round its middle', () => {
    expect(ahead(heap(false, 3).laid)).toBeLessThan(0.85);
  });
  for (const seed of [3, 4, 5])
    it(`seed ${seed}: away from the wall, the big ones near, the small ones far`, () => {
      const { laid } = heap(true, seed);
      expect(ahead(laid)).toBeGreaterThan(0.9);
      expect(falloff(laid)).toBeGreaterThan(1.5);
    });
  it('lie on the bank under them, sunk a hand at most', () => {
    const bank = mound(1, createRng(7), { at: [hx, hy, 0], r: [2.9, 1.2], h: 1, color: [1, 1, 1] });
    const high = (x: number, y: number): number => topAt(bank, x, y) ?? 0;
    const { laid } = rubble(1, createRng(4), [hx, hy, 0], [1.6, 0.8, 0.9], 12, 0, undefined, {
      ...fan,
      bank: high,
    });
    const [first] = laid;
    if (!first) throw new Error('no stones');
    // The first and largest stone by itself: above the bank, and not in the air over it.
    const { positions } = first.mesh;
    expect(topAt(first.mesh, first.x, first.y) ?? 0).toBeGreaterThan(high(first.x, first.y) + 0.1);
    // Its underside against the bank below, all over it: the bank falls away from its middle.
    const under = { ...first.mesh, positions: positions.map((v, k) => (k % 3 === 2 ? -v : v)) };
    let low = Number.POSITIVE_INFINITY;
    for (let i = -10; i <= 10; i++)
      for (let j = -10; j <= 10; j++) {
        const [x, y] = [first.x + (i / 20) * first.s, first.y + (j / 20) * first.s];
        const z = topAt(under, x, y);
        if (z !== null) low = Math.min(low, -z - high(x, y));
      }
    expect(low).toBeLessThan(0);
    expect(low).toBeGreaterThan(-0.5);
  });
});

describe('the open roof', () => {
  it('is widest over the breach and never cut to a ruler', () => {
    const vl = 8.4;
    const edges = Array.from({ length: 17 }, (_, k) => roofGap(1 + k * 0.42, vl, -HALF_X - 0.6));
    const wide = edges.map((e) => (e ? e[1] - e[0] : 0));
    expect(Math.max(...wide.slice(-4))).toBeGreaterThan(Math.max(...wide.slice(0, 4)) + 0.8);
    // Course to course the edge steps in and out by a slate or so.
    const steps = edges.slice(1).map((e, i) => Math.abs((e?.[0] ?? 0) - (edges[i]?.[0] ?? 0)));
    expect(steps.filter((x) => x > 0.08).length).toBeGreaterThan(8);
  });
});

describe('the open roof at every LOD', () => {
  it('breaks each rafter at one place near and further off: only the splinters go', () => {
    const gap = (v: number) => roofGap(v, 8.4, -HALF_X - 0.6);
    const [near, far] = ([0, 1] as const).map((lod) => rafters(lod, gap, createRng(5)));
    if (!near || !far) throw new Error('no rafters');
    const corners = (m: Mesh): string[] =>
      Array.from({ length: m.positions.length / 3 }, (_, i) =>
        m.positions.slice(i * 3, i * 3 + 3).join(),
      );
    const all = new Set(corners(near));
    expect(all.size).toBeGreaterThan(new Set(corners(far)).size);
    expect(corners(far).filter((c) => !all.has(c))).toEqual([]);
  });
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: the strip under the ridge is whole, the slope below it is open`, () => {
      const roof = compiled(hall.rts_barracks_damaged, lod).parts.find(
        (p) => p.name === 'roof_r',
      )?.mesh;
      if (!roof) throw new Error('no roof_r');
      // Seen from inside: LOD1's courses bridged the strip over boards that were not there.
      const below = { ...roof, positions: roof.positions.map((q, k) => (k % 3 === 2 ? -q : q)) };
      /** Are there boards over the breach's middle, `v` metres down the −Y slope? */
      const roofed = (v: number): boolean =>
        [-0.6, 0, 0.6].every((d) => {
          const low = topAt(below, BREACH_X - 0.3 + d, -v * dmath.cos(PITCH));
          return low !== null && Math.abs(-low - (RIDGE - v * dmath.sin(PITCH))) < 0.02;
        });
      expect([0.2, 0.4, 0.6, 0.75].filter((v) => !roofed(v))).toEqual([]);
      expect([3, 5, 7].filter(roofed)).toEqual([]);
    }, 120_000);
});

describe('broken stone', () => {
  it('is paler where it split than the weathered skin beside it', () => {
    const { stones } = rubble(0, createRng(2), [0, 0, 0], [1, 1, 1], 12, 0);
    const [split, skin]: [number[], number[]] = [[], []];
    for (let i = 0; i < stones.colors.length; i += 3) {
      // Before weathering every split face wears the one core tone, scaled; it is the yellower.
      const [r = 0, , b = 0] = stones.colors.slice(i, i + 3);
      (r > 0.68 ? split : skin).push(r + b);
    }
    const mean = (xs: readonly number[]): number => xs.reduce((n, x) => n + x, 0) / xs.length;
    expect(split.length).toBeGreaterThan(50);
    expect(mean(split)).toBeGreaterThan(1.5 * mean(skin));
  });
  it('is stone: no block takes the tint of a rope for its own tone', () => {
    for (const name of ['rts_barracks', 'rts_barracks_damaged'] as const) {
      const m = partOf(name, 'walls', 0);
      let white = 0;
      for (let i = 0; i < m.colors.length; i += 3) if ((m.colors[i + 2] ?? 0) > 0.95) white++;
      expect([name, white]).toEqual([name, 0]);
    }
  }, 120_000);
});
