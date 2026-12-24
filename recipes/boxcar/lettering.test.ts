// The road name stands whole on the boards. Failure first: painted straight across the frame it
// broke at every post and brace ("CLIN(HFI ELD", "NORF( LK & WESTERM").
import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  createRng,
  type Mesh,
  measureText,
  planar,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { boxcar, boxcar_nw } from './boxcar.ts';
import { type Face, type Line, type Span, setLine } from './lettering.ts';
import { boardPanel, covers, frameOf } from './sides.ts';
import { BOARD_TONES, rustRuns, wearOf } from './wear.ts';

const ROMAN: Face = { font: 'serif', weight: 0.13 };
const HALF = 12.573 / 2;
const frame = frameOf(HALF, 0.915, 1.0, 3.8);

function line(str: string, height: number, base = 2.6): Line {
  const blocked = [...frame.posts, ...frame.braces, ...frame.straps].flatMap((m): Span[] => {
    const c = covers(m, base, base + height);
    return c ? [[-c[1], -c[0]]] : [];
  });
  return { str, height, field: [-HALF + 0.12, -1.035], blocked, centre: -3.8 };
}
const hits = (at: number, width: number, o: Line): boolean =>
  o.blocked.some(([from, to]) => at < to && at + width > from);

describe('boxcar lettering', () => {
  for (const [str, height] of [
    ['CLINCHFIELD', 0.26],
    ['NORFOLK & WESTERN', 0.2],
    ['NORFOLK', 0.21],
    ['& WESTERN', 0.21],
  ] as const) {
    it(`'${str}' set straight on would cross the frame`, () => {
      const o = line(str, height);
      const start = -3.8 - measureText(str, { height, ...ROMAN }) / 2;
      const crossing = [...str].filter((ch, i) => {
        if (ch === ' ') return false;
        const at = start + measureText(str.slice(0, i + 1), { height, ...ROMAN });
        const width = measureText(ch, { height, ...ROMAN });
        return hits(at - width, width, o);
      });
      expect(crossing.length).toBeGreaterThan(1);
    });

    it(`'${str}' is set in order, every letter clear of the frame`, () => {
      const o = line(str, height);
      const set = setLine(o, ROMAN);
      expect(set.map((q) => q.ch).join('')).toBe(str.replaceAll(' ', ''));
      let pen = o.field[0];
      for (const q of set) {
        expect(hits(q.at, q.width, o)).toBe(false);
        expect(q.at).toBeGreaterThanOrEqual(pen);
        pen = q.at + q.width;
      }
      expect(pen).toBeLessThanOrEqual(o.field[1]);
    });
  }

  it('a name that cannot fit is an error, not a blank side', () => {
    expect(() => setLine(line('CLINCHFIELD', 0.45), ROMAN)).toThrow('T3D_RECIPE_INVALID');
  });

  for (const asset of [boxcar, boxcar_nw])
    it(`${asset.name}: all lettering lies flat on the boards at every LOD`, () => {
      for (const lod of [0, 1, 2] as const) {
        const m = compiled(asset, lod).parts.find((p) => p.name === 'lettering')?.mesh;
        if (!m) throw new Error(`no lettering at LOD${lod}`);
        expect(boundsOf(m).max[1]).toBeLessThan(1.33 + 0.005);
        for (let i = 1; i < m.positions.length; i += 3)
          expect(Math.abs(m.positions[i] ?? 0)).toBeGreaterThan(1.329);
      }
    });
});

describe('boxcar rust', () => {
  it('no rust run crosses a letter', () => {
    // A run down the D of CLINCHFIELD read as "LI)".
    for (const asset of [boxcar, boxcar_nw]) {
      const parts = compiled(asset, 0).parts;
      const box = (name: string): (readonly number[])[] => {
        const m = parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        const out: number[][] = [];
        for (let t = 0; t < m.indices.length; t += 3) {
          const at = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
          const v = (k: number): number[] => at.map((i) => m.positions[i + k] ?? 0);
          const [x, y, z] = [v(0), v(1), v(2)];
          out.push([
            Math.min(...x),
            Math.max(...x),
            Math.sign(y[0] ?? 0),
            Math.min(...z),
            Math.max(...z),
          ]);
        }
        return out;
      };
      const letters = box('lettering');
      const crossed = box('rust_streaks').filter(([x0 = 0, x1 = 0, s = 0, z0 = 0, z1 = 0]) =>
        letters.some(
          ([a0 = 0, a1 = 0, b = 0, c0 = 0, c1 = 0]) =>
            b === s && a0 < x1 && a1 > x0 && c0 < z1 && c1 > z0,
        ),
      );
      expect(crossed.length).toBe(0);
    }
  });
});

describe('the boxcar at LOD1', () => {
  const part = (asset: typeof boxcar, lod: 0 | 1, name: string): Mesh => {
    const m = compiled(asset, lod).parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`no ${name}`);
    return m;
  };
  it('keeps every letter of the name where it stands near by', () => {
    // Failure first: spaced by another font's widths, the whole name jumped sideways.
    for (const asset of [boxcar, boxcar_nw]) {
      const spots = (lod: 0 | 1): number[] => {
        const m = part(asset, lod, 'lettering');
        const out: number[] = [];
        for (let v = 0; v < m.positions.length; v += 3) {
          const [x = 0, y = 0, z = 0] = m.positions.subarray(v, v + 3);
          // The name, left of the door on one side.
          if (y < 0 && x < -1 && z > 2.42 && z < 2.95) out.push(x);
        }
        return out;
      };
      const near = spots(0);
      const off = spots(1).map((x) => Math.min(...near.map((q) => Math.abs(q - x))));
      expect([asset.name, off.length > 50, Math.max(...off) < 0.05]).toEqual([
        asset.name,
        true,
        true,
      ]);
    }
  });

  it('keeps the grab irons off the ends, on their legs', () => {
    // Failure first: without legs they were laid on the wall, and sank into its ribs.
    const [near, mid] = [0, 1].map((l) => boundsOf(part(boxcar, l as 0 | 1, 'ladders')));
    for (const k of [0, 1] as const)
      expect(Math.abs((near?.max[k] ?? 0) - (mid?.max[k] ?? 9))).toBeLessThan(0.01);
  });
});

describe('boxcar rust runs', () => {
  it('narrow as they fall and end thin, no two alike', () => {
    // Failure first: two slivers with straight sides, one on the other, read as a stack of bricks.
    const from = [0, 1, 2, 3, 4, 5].map((k) => ({
      at: [k, -1.33, 3.6] as Vec3,
      s: -1,
      floor: 1.3,
      reach: 1.6,
    }));
    const wall = planar({
      points: [
        [-1, -1.33, 1],
        [6, -1.33, 1],
        [6, -1.33, 4],
        [-1, -1.33, 4],
      ],
      color: [0.23, 0.05, 0.026],
    });
    const m = rustRuns(createRng(7), wall, from, [0.23, 0.05, 0.026]);
    const ends = new Set<string>();
    for (const { at } of from) {
      const run: [number, number][] = [];
      for (let v = 0; v < m.positions.length; v += 3) {
        const [x = 0, , z = 0] = m.positions.subarray(v, v + 3);
        if (Math.abs(x - at[0]) < 0.3) run.push([x, z]);
      }
      const foot = Math.min(...run.map(([, z]) => z));
      const wide = (lo: number, hi: number): number => {
        const xs = run
          .filter(([, z]) => {
            const t = (at[2] - z) / (at[2] - foot);
            return t >= lo && t <= hi;
          })
          .map(([x]) => x);
        return Math.max(...xs) - Math.min(...xs);
      };
      expect(wide(0.999, 1)).toBeLessThan(0.25 * wide(0, 0.001));
      expect(wide(0.25, 0.35)).toBeLessThan(0.95 * wide(0, 0.001));
      ends.add(foot.toFixed(2));
    }
    expect(ends.size).toBeGreaterThan(3);
  });
});

it('no two rust runs on the sill are alike', () => {
  // Failure first: one every 45 cm, as long as the sill is high, was a row of orange teeth.
  const m = compiled(boxcar, 0).parts.find((p) => p.name === 'sill_rust')?.mesh;
  const feet: number[] = [];
  for (let v = 0; m && v < m.positions.length; v += 3) {
    const [, y = 0, z = 0] = m.positions.subarray(v, v + 3);
    if (y < 0 && z < 1.07) feet.push(z);
  }
  const lowest = [...new Set(feet.map((z) => z.toFixed(2)))];
  expect(feet.length).toBeGreaterThan(5);
  expect(lowest.length).toBeGreaterThan(4);
});

describe('boxcar boards', () => {
  it('are one paint batch: the freshest board is under half as light again as the dullest', () => {
    // A board back at the paint chip among neighbours faded to two thirds of it was 2.1 times.
    const tones = Object.values(BOARD_TONES);
    expect(Math.max(...tones) / Math.min(...tones)).toBeLessThan(1.5);
  });

  it('wear those tones: one a board, from soaked to renewed', () => {
    // Under the rain wash and with the rails far below, a board's tone is all that sets it apart.
    const [paint, n, h]: readonly [Vec3, number, number] = [[0.5, 0.2, 0.1], 40, 0.05];
    const side = boardPanel([3, 1.33, 0], [-2, 0, 0], [0, 0, n * h], n, 0, paint, 1);
    const worn = (boards: boolean): Float32Array =>
      wearOf(createRng(2), paint, { z0: 0, h }).painted(side, { boards, ground: -10 }).colors;
    const [toned, plain] = [worn(true), worn(false)];
    const boards = new Map<number, number[]>();
    for (let t = 0; t < side.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => side.indices[t + k] ?? 0);
      const z = ids.reduce((sum, i) => sum + (side.positions[i * 3 + 2] ?? 0) / 3, 0);
      const k = Math.floor(z / h);
      const of = ids.map((i) => (toned[i * 3] ?? 0) / (plain[i * 3] ?? 1));
      boards.set(k, [...(boards.get(k) ?? []), ...of]);
    }
    expect(boards.size).toBe(n);
    for (const of of boards.values()) expect(Math.max(...of) - Math.min(...of)).toBeLessThan(1e-5);
    const tones = [...boards.values()].map((of) => of[0] ?? 0);
    expect(Math.max(...tones)).toBeCloseTo(BOARD_TONES.renewed, 5);
    expect(Math.min(...tones)).toBeCloseTo(BOARD_TONES.soaked, 5);
  });

  it('run along the car, as sheathed (NARA photo), not up it', () => {
    const m = compiled(boxcar, 0).parts.find((p) => p.name === 'body')?.mesh;
    if (!m) throw new Error('no body');
    // U runs along the boards: along X on a side, so a step in X moves U and a step in Z does not.
    const [i, j] = [m.indices[0] ?? 0, m.indices[1] ?? 0];
    expect(m.positions[i * 3 + 2]).toBeCloseTo(m.positions[j * 3 + 2] ?? 0, 6);
    expect(m.uvs[i * 2]).not.toBeCloseTo(m.uvs[j * 2] ?? 0, 6);
  });
});
