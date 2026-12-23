// A ground patch reads as ground: its grain has no direction, it does not shine, and its rim has no
// hooks. Failure case first: the library's `sand`, painted as wind ripples, lies on a disc as planks.
import { describe, expect, it } from 'bun:test';
import {
  type CustomStripId,
  createRng,
  DEFAULT_SHEET,
  dmath,
  type Mesh,
  type StripId,
  sheetFor,
  spanOf,
  stripRect,
  valueNoise,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { palm } from '../../palm/palm.ts';
import { STRIP_INSET } from '../terrain/strip-inset.ts';
import { type Floor, floorPatch, groundStrip } from './floor.ts';
import { openEdges } from './joint.ts';

const SIZE = 2048;
const sheet = sheetFor(compiled(palm, 0), { ...DEFAULT_SHEET, size: SIZE });

/** Mean brightness step per metre along the strip and across it, and the mean roughness. */
function grain(strip: StripId, band: number): { ratio: number; roughness: number } {
  const r = stripRect(strip);
  const pad = (r.v1 - r.v0) * STRIP_INSET;
  const [y0, y1] = [Math.ceil((r.v0 + pad) * SIZE), Math.floor((r.v1 - pad) * SIZE)];
  const channels = sheet.albedo.length / (SIZE * SIZE);
  const lum = (x: number, y: number): number => {
    const i = (y * SIZE + (x % SIZE)) * channels;
    return (sheet.albedo[i] ?? 0) + (sheet.albedo[i + 1] ?? 0) + (sheet.albedo[i + 2] ?? 0);
  };
  const perU = spanOf(strip) / SIZE;
  const perV = band / (y1 - y0);
  // Steps of the same length in metres both ways.
  const lag = Math.max(1, Math.round(perV / perU));
  let [along, across, rough, n] = [0, 0, 0, 0];
  for (let y = y0; y + 1 < y1; y++)
    for (let x = 0; x < SIZE; x++) {
      along += Math.abs(lum(x + lag, y) - lum(x, y)) / (lag * perU);
      across += Math.abs(lum(x, y + 1) - lum(x, y)) / perV;
      rough += sheet.orm[(y * SIZE + x) * (sheet.orm.length / (SIZE * SIZE)) + 1] ?? 0;
      n++;
    }
  return {
    ratio: Math.max(along / across, across / along),
    roughness: rough / n / 255,
  };
}

describe('ground strips', () => {
  it("the library's sand fails: its ripples run one way", () => {
    expect(grain('sand', 1).ratio).toBeGreaterThan(1.6);
  }, 300_000);

  it("the palm's sand has grain without a direction, and is matt", () => {
    const g = grain('palm_sand' as CustomStripId, 1.2 * (1 - 2 * STRIP_INSET));
    expect(g.ratio).toBeLessThan(1.35);
    expect(g.roughness).toBeGreaterThan(0.9);
  }, 300_000);
});

describe('ground patch', () => {
  const floor: Floor = {
    radius: 4,
    sides: [28, 16, 8],
    ground: groundStrip('floor_test_ground', 4, {
      tones: ['#555544', '#666655', '#777766'],
      bits: { tone: '#888877', share: 0.2 },
      painted: 1.2,
    }),
    mix: [[1, 1, 1]],
    rim: [1, 1, 1],
    wobble: 0.16,
  };
  /** Turn at each outline point, radians: a smooth closed outline of n points turns 2π/n at each. */
  const turns = (m: Mesh, n: number): number[] => {
    const far = new Map<number, [number, number]>();
    for (let i = 0; i < m.positions.length; i += 3) {
      const p: [number, number] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0];
      const k = Math.round((dmath.atan2(p[1], p[0]) / (2 * Math.PI) + 1) * n * 64) % (n * 64);
      if (k % 64 !== 0) continue;
      const o = far.get(k / 64);
      if (!o || dmath.hypot(...p) > dmath.hypot(...o)) far.set(k / 64, p);
    }
    const at = (k: number): [number, number] => far.get((k + n) % n) ?? [0, 0];
    return Array.from({ length: n }, (_, k) => {
      const [a, b, c] = [at(k - 1), at(k), at(k + 1)];
      const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
      return dmath.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    });
  };

  // Measured on the plain radius, an outline drawn in to 88 % of it kept a third of the inner colour.
  it('wears its rim colour all along its outline, drawn in or pushed out', () => {
    const red: Floor = { ...floor, mix: [[0, 0, 1]], rim: [1, 0, 0] };
    for (let seed = 1; seed <= 12; seed++)
      for (const lod of [0, 1] as const) {
        const m = floorPatch(red, lod, valueNoise(createRng(seed), { scale: 1.1, octaves: 2 }));
        const n = red.sides[lod];
        const outer = new Map<number, [number, number]>();
        for (let i = 0; i < m.positions.length / 3; i++) {
          const [x, y] = [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0];
          const k = ((dmath.atan2(y, x) / (2 * Math.PI) + 1) * n) % n;
          if (Math.abs(k - Math.round(k)) > 1e-3) continue;
          const r = dmath.hypot(x, y);
          const at = Math.round(k) % n;
          if (r > (outer.get(at)?.[0] ?? 0)) outer.set(at, [r, m.colors[i * 3] ?? 0]);
        }
        expect(outer.size).toBe(n);
        for (const [, red] of outer.values()) expect(red).toBeCloseTo(1, 5);
      }
  });

  // Measured to the curve its corners stand on, the middle of a side was still inside: with four sides,
  // 0.71 of the way out.
  it('wears it between its corners too, however few they are', () => {
    for (const [sides, wobble] of [
      [4, 0],
      [16, 0.16],
      [28, 0.3],
    ] as const) {
      const red: Floor = {
        ...floor,
        sides: [sides, sides, 8],
        wobble,
        mix: [[0, 0, 1]],
        rim: [1, 0, 0],
      };
      for (let seed = 1; seed <= 6; seed++) {
        const m = floorPatch(red, 0, valueNoise(createRng(seed), { scale: 1.1, octaves: 2 }));
        const rim = openEdges(m).flat();
        expect(rim.length).toBeGreaterThan(2 * sides);
        for (const v of rim) expect(m.colors[v * 3] ?? 0).toBeCloseTo(1, 5);
      }
    }
  });

  it('its rim undulates without hooks, whatever the seed', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const m = floorPatch(floor, 0, valueNoise(createRng(seed), { scale: 1.1, octaves: 2 }));
      expect(Math.max(...turns(m, 28).map(Math.abs))).toBeLessThan(0.6);
    }
  });
});
