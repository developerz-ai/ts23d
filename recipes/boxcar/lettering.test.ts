// The road name stands whole on the boards. Failure first: painted straight across the frame it
// broke at every post and brace ("CLIN(HFI ELD", "NORF( LK & WESTERM").
import { describe, expect, it } from 'bun:test';
import { boundsOf, createRng, measureText, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { boxcar, boxcar_nw } from './boxcar.ts';
import { type Face, type Line, type Span, setLine } from './lettering.ts';
import { boardPanel, covers, frameOf } from './sides.ts';
import { BOARD_TONES, wearOf } from './wear.ts';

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
