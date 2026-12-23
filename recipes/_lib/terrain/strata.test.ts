// The cut sides of a terrain tile. Failure first: one texture row stretched over a 1,000 m wall
// (32 texels, blurred brown: varnished wood); rock at true scale whose cracks closed into knots over a
// grain of upright fibres (a plank all the same: only the scale was looked at); a border under the block's base; a contact line that
// leaves a gap in the wall; soil beside a crest that crosses over the border and faces inward.

import { describe, expect, it } from 'bun:test';
import {
  box,
  type CustomStripId,
  DEFAULT_SHEET,
  defineAsset,
  dmath,
  heightfield,
  hex,
  type Mesh,
  sheetFor,
  stripRect,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { TERRAIN_BEDS, TERRAIN_MASSIVE, TERRAIN_TILL, WALL_ROW } from './materials.ts';
import { cutBlock, type Geology, unitsUp } from './strata.ts';

const RED = hex('#aa3322');
const GREY = hex('#888888');
const rock: Geology = {
  base: 0,
  units: [
    { thickness: 90, color: RED, stand: 1 },
    { thickness: 60, color: GREY, stand: 1 },
  ],
  foot: (x) => 0.1 * x + 30 * dmath.sin(x / 200),
  soil: () => 8,
  soilColor: [0.2, 0.1, 0.05],
  bedrock: (x) => (Math.abs(x) < 200 ? 60 : Infinity),
  fillColor: [0.5, 0.45, 0.3],
};
const N = 32;
const surface = (lift = 300): Mesh =>
  heightfield({
    rect: [-1000, -1000, 1000, 1000],
    cells: [N, N],
    height: (x, y) => lift + 120 * dmath.sin(x / 130) + 60 * dmath.cos(y / 90),
    color: [0.5, 0.5, 0.5],
  });
/** The wall triangles of the south cut (normal −Y), as vertex indices. */
const south = (m: Mesh): number[][] => {
  const out: number[][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    if (v.every((k) => (m.normals[k * 3 + 1] ?? 0) === -1)) out.push(v);
  }
  return out;
};

describe('cutBlock', () => {
  const s = surface();
  const m = cutBlock(s, [N, N], rock, { stride: 4 });

  it('refuses a border that dips to the base, and a stride that skips the corner', () => {
    expect(() => cutBlock(surface(100), [N, N], rock, { stride: 4 })).toThrow(/not above the base/);
    expect(() => cutBlock(s, [N, N], rock, { stride: 5 })).toThrow(/does not divide/);
  });

  it('draws rock at true scale: a texture row never stands for more than WALL_ROW metres', () => {
    const r = stripRect(TERRAIN_BEDS);
    let seen = 0;
    for (const v of south(m)) {
      const inBeds = v.every((k) => {
        const f = ((m.uvs[k * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0);
        return f >= 0 && f <= 1;
      });
      if (!inBeds) continue;
      const [lo, hi] = [Math.min(...v.map((k) => m.positions[k * 3 + 2] ?? 0)), 0];
      for (const k of v) {
        const dz = (m.positions[k * 3 + 2] ?? 0) - lo + hi;
        if (dz < 1) continue;
        const base = v.find((q) => m.positions[q * 3] === m.positions[k * 3] && q !== k);
        if (base === undefined) continue;
        const dv = Math.abs((m.uvs[k * 2 + 1] ?? 0) - (m.uvs[base * 2 + 1] ?? 0)) / (r.v1 - r.v0);
        const rise = Math.abs((m.positions[k * 3 + 2] ?? 0) - (m.positions[base * 3 + 2] ?? 0));
        expect(rise / dv).toBeCloseTo(WALL_ROW, 0);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('covers each wall exactly once: no gap at a contact, no overlap', () => {
    let area = 0;
    for (const [a, b, c] of south(m)) {
      const p = (k: number | undefined): [number, number] => [
        m.positions[(k ?? 0) * 3] ?? 0,
        m.positions[(k ?? 0) * 3 + 2] ?? 0,
      ];
      const [A, B, C] = [p(a), p(b), p(c)];
      // Counter-clockwise seen from outside, so every signed area is positive.
      const twice = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      expect(twice).toBeGreaterThan(-0.5);
      area += twice / 2;
    }
    let under = 0;
    for (let i = 0; i < N; i++)
      under += (((s.positions[i * 3 + 2] ?? 0) + (s.positions[i * 3 + 5] ?? 0)) / 2) * (2000 / N);
    expect(area / under).toBeCloseTo(1, 4);
  });

  it('covers it where a joint inside one rock and a contact both run out between two columns', () => {
    // A cliff over a deep, narrow fill: the thick unit is drawn as courses, and several of them end
    // between the same two columns. Weighed by area alone, the gaps and the overlaps cancel out.
    const steep: Geology = {
      ...rock,
      units: [
        { thickness: 300, color: RED, stand: 1 },
        { thickness: 60, color: GREY, stand: 1 },
      ],
      foot: (x) => 0.6 * x + 40 * dmath.sin(x / 90),
      bedrock: (x) => (Math.abs(x) < 300 ? 40 + Math.abs(x) : Infinity),
    };
    const wall = cutBlock(s, [N, N], steep, { stride: 4 });
    const at = (k: number, c: number): number => wall.positions[k * 3 + c] ?? 0;
    const faces = south(wall);
    let [gap, over] = [0, 0];
    for (let i = 0; i < 997; i++) {
      const x = -1000 + ((i + 0.37) / 997) * 2000;
      const spans = faces.flatMap((v): [number, number][] => {
        const z = v.flatMap((a, k) => {
          const b = v[(k + 1) % 3] ?? a;
          if (at(a, 0) < x === at(b, 0) < x) return [];
          return [at(a, 2) + ((x - at(a, 0)) / (at(b, 0) - at(a, 0))) * (at(b, 2) - at(a, 2))];
        });
        return z.length === 2 ? [[Math.min(...z), Math.max(...z)]] : [];
      });
      spans.sort((p, q) => p[0] - q[0]);
      let top = 0;
      for (const [from, to] of spans) {
        gap = Math.max(gap, from - top);
        if (to > from + 1e-3) over = Math.max(over, top - from);
        top = Math.max(top, to);
      }
    }
    expect(gap).toBeLessThan(0.01);
    expect(over).toBeLessThan(0.01);
  });

  it("tops the wall with the surface's own border points", () => {
    const top = new Map<number, number>();
    for (const v of south(m))
      for (const k of v) {
        const x = m.positions[k * 3] ?? 0;
        top.set(x, Math.max(top.get(x) ?? -Infinity, m.positions[k * 3 + 2] ?? 0));
      }
    for (let i = 0; i <= N; i++) {
      const x = s.positions[i * 3] ?? 0;
      expect(top.get(x)).toBe(s.positions[i * 3 + 2] ?? 0);
      top.delete(x);
    }
    // What is left are the ends of contacts between two columns: under the soil, so well under the border.
    const cell = 2000 / N;
    for (const [x, z] of top) {
      const i = Math.floor((x + 1000) / cell);
      const t = (x + 1000) / cell - i;
      const at = (k: number): number => s.positions[k * 3 + 2] ?? 0;
      expect(z).toBeLessThan(at(i) + (at(i + 1) - at(i)) * t - 1);
    }
  });
});

describe('cutBlock under a rough border', () => {
  /** A block 1 m to a cell whose south border has these heights, and its south wall as triangles. */
  const cutUnder = (
    heights: readonly number[],
    g: Partial<Geology>,
    stride: number,
  ): [number, number][][] => {
    const n = heights.length - 1;
    const m = cutBlock(
      heightfield({
        rect: [0, 0, n, n],
        cells: [n, n],
        height: (x) => heights[Math.round(x)] ?? 0,
        color: [0.5, 0.5, 0.5],
      }),
      [n, n],
      { ...rock, foot: () => 0, bedrock: () => Infinity, ...g },
      { stride },
    );
    return south(m).map((v) =>
      v.map((k): [number, number] => [m.positions[k * 3] ?? 0, m.positions[k * 3 + 2] ?? 0]),
    );
  };
  const twice = ([a, b, c]: [number, number][]): number =>
    ((b?.[0] ?? 0) - (a?.[0] ?? 0)) * ((c?.[1] ?? 0) - (a?.[1] ?? 0)) -
    ((b?.[1] ?? 0) - (a?.[1] ?? 0)) * ((c?.[0] ?? 0) - (a?.[0] ?? 0));

  it.each([
    ['a crest between two columns', [100, 100, 200, 100, 100], 4],
    ['a notch between two columns', [200, 200, 60, 200, 200], 4],
    ['a cliff', [40, 40, 40, 300, 300], 4],
    ['a border close over the base', [10, 10, 110], 2],
  ] as const)('faces out and covers the wall once: %s', (_, heights, stride) => {
    const wall = cutUnder(heights, {}, stride);
    for (const t of wall) expect(twice(t)).toBeGreaterThan(-1e-4);
    const under = heights.slice(1).reduce((sum, h, i) => sum + (h + (heights[i] ?? 0)) / 2, 0);
    expect(wall.reduce((sum, t) => sum + twice(t) / 2, 0)).toBeCloseTo(under, 2);
  });

  it('draws a course that shows only between two columns', () => {
    // Beds that climb 100 m from one column to the next cross a 22 m wall of rock inside the cell: with
    // only their ends clamped to the wall, those that show in its middle were not there.
    const units: Geology['units'] = [
      { thickness: 10, color: RED, stand: 1 },
      { thickness: 10, color: GREY, stand: 1 },
    ];
    const wall = cutUnder([30, 30], { units, foot: (x) => 100 * x }, 1);
    const over = (x: number, z: number): number =>
      wall.filter((t) =>
        [0, 1, 2].every((k) => {
          const a = t[k] ?? [0, 0];
          const b = t[(k + 1) % 3] ?? [0, 0];
          return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0;
        }),
      ).length;
    // Every contact is a line of slope 100: points on either side of one lie on different triangles.
    for (const [x, z] of [
      [0.72, 17],
      [0.31, 4],
      [0.13, 11],
    ] as const)
      expect(over(x, z)).toBe(1);
    const steep = wall.flatMap((t) =>
      t.flatMap((a, k) => {
        const b = t[(k + 1) % 3] ?? a;
        const run = b[0] - a[0];
        return run > 1e-6 && Math.abs((b[1] - a[1]) / run - 100) < 0.01 ? [a[1] - 100 * a[0]] : [];
      }),
    );
    // Contacts every 10 m, from those that leave at the wall's far foot to those over its near top.
    expect(new Set(steep.map((h) => Math.round(h))).size).toBeGreaterThanOrEqual(11);
    expect(wall.reduce((sum, t) => sum + twice(t) / 2, 0)).toBeCloseTo(30, 4);
  });

  it('keeps the thin end of a course that runs out', () => {
    // The second unit is 5 mm thick at the left column, where the wall's rock ends, and 1 m at the right.
    const wall = cutUnder(
      [98.005, 99],
      { units: [{ thickness: 90, color: RED, stand: 1 }], soil: () => 8, base: 0 },
      1,
    );
    expect(wall.reduce((sum, t) => sum + twice(t) / 2, 0)).toBeCloseTo((98.005 + 99) / 2, 4);
  });
});

describe('unitsUp', () => {
  it('names the unit at a height, and repeats the stack above and below', () => {
    const unitAt = unitsUp(rock.units);
    expect(unitAt(10).color).toBe(RED);
    expect(unitAt(100).color).toBe(GREY);
    expect(unitAt(160).color).toBe(RED);
    expect(unitAt(-10).color).toBe(GREY);
  });
});

describe('the rock painted on a cut', () => {
  const SIZE = 2048;
  /** Texels to 5 m of rock: along the wall, and up it. */
  const FIVE = [8, 1] as const;
  /** The usable rows of a wall strip: how much lighter each texel is than its bed is there. */
  const relief = (strip: CustomStripId): number[][] => {
    const asset = defineAsset({
      name: 'row',
      kind: 'prop',
      budget: { triangles: [20, 20, 20] },
      build: (ctx) => ctx.part('row', box({ size: [1, 1, 0.1], color: [1, 1, 1], strip })),
    });
    const { albedo } = sheetFor([compiled(asset, 0)], { ...DEFAULT_SHEET, size: SIZE });
    const r = stripRect(strip);
    const [x0, y0] = [Math.round(r.u0 * SIZE), Math.round(r.v0 * SIZE)];
    const [wide, high] = [Math.round((r.u1 - r.u0) * SIZE), Math.round((r.v1 - r.v0) * SIZE)];
    const rim = Math.round((high * 5) / 32);
    return Array.from({ length: high - 2 * rim }, (_, j) => {
      const row = Array.from(
        { length: wide },
        (_, i) => albedo[((y0 + rim + j) * SIZE + ((x0 + i) % SIZE)) * 4 + 1] ?? 0,
      );
      return row.map((v, i) => {
        let sum = 0;
        for (let k = -96; k <= 96; k += 4) sum += row[(i + k + wide) % wide] ?? 0;
        return v - sum / 49;
      });
    });
  };
  const each = (m: readonly number[][], f: (v: number, i: number, j: number) => void): void => {
    m.forEach((row, j) => {
      row.forEach((v, i) => {
        f(v, i, j);
      });
    });
  };
  /** How much more the paint changes over 5 m along the wall than over 5 m up it. */
  const fibres = (m: readonly number[][]): number => {
    const step = (di: number, dj: number): number => {
      let sum = 0;
      each(m.slice(0, m.length - 1), (v, i, j) => {
        const to = m[j + dj]?.[(i + di) % (m[j]?.length ?? 1)] ?? 0;
        sum += (v - to) * (v - to);
      });
      return sum;
    };
    return step(FIVE[0], 0) / step(0, FIVE[1]);
  };
  /** Of what is dark as a crack is, the share in cracks more than 30 m high: through a bed and on. */
  const throughBeds = (m: readonly number[][]): number => {
    let square = 0;
    each(m, (v) => {
      square += v * v;
    });
    const dark = -1.5 * Math.sqrt(square / (m.length * (m[0]?.length ?? 1)));
    const seen = m.map((row) => row.map((v) => v >= dark));
    let [all, through] = [0, 0];
    each(m, (_, i0, j0) => {
      if (seen[j0]?.[i0] !== false) return;
      const crack: (readonly [number, number])[] = [];
      const visit = (i: number, j: number): void => {
        const row = seen[j];
        if (row?.[i] !== false) return;
        row[i] = true;
        crack.push([i, j]);
      };
      visit(i0, j0);
      for (let k = 0; k < crack.length; k++) {
        const [i, j] = crack[k] ?? [0, 0];
        visit(i + 1, j);
        visit(i - 1, j);
        visit(i, j + 1);
        visit(i, j - 1);
      }
      const rows = crack.map(([, j]) => j);
      all += crack.length;
      if (Math.max(...rows) - Math.min(...rows) + 1 > 6) through += crack.length;
    });
    return through / all;
  };

  it('has no fibres: what is small in it is as wide as it is high', () => {
    expect(fibres(relief(TERRAIN_BEDS))).toBeLessThan(1.1);
    expect(fibres(relief(TERRAIN_TILL))).toBeLessThan(0.9);
    // Its long steep joints are upright, and they are all that is.
    expect(fibres(relief(TERRAIN_MASSIVE))).toBeLessThan(1.6);
  }, 120_000);

  // Failure first: every bed was round from parting to parting and ran the wall's whole length: stacked logs.
  it('has ledges with broken edges: hollows a block long, not only joints and grain', () => {
    const m = relief(TERRAIN_BEDS);
    let square = 0;
    each(m, (v) => {
      square += v * v;
    });
    const dark = -Math.sqrt(square / (m.length * (m[0]?.length ?? 1)));
    let [all, long] = [0, 0];
    for (const row of m) {
      let run = 0;
      for (const v of [...row, 0]) {
        if (v < dark) run++;
        else {
          all += run;
          // Fifteen metres and more.
          if (run >= 3 * FIVE[0]) long += run;
          run = 0;
        }
      }
    }
    expect(long / all).toBeGreaterThan(0.3);
  }, 120_000);

  it('breaks layered rock bed by bed: no crack runs on up the wall', () => {
    expect(throughBeds(relief(TERRAIN_BEDS))).toBeLessThan(0.1);
  }, 120_000);
});
