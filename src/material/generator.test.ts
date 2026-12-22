import { beforeAll, describe, expect, it } from 'bun:test';
import { encodePng, Ts23dError } from '../core/index.ts';
import { DEFAULT_SHEET, type PaintedSheet, paintTrimSheet } from './generator.ts';
import { decodePng } from './paint/decode-png.ts';
import {
  CELLS,
  cellRect,
  FOLIAGE_CELLS,
  STRIP_H,
  STRIPS,
  type StripId,
  stripRect,
} from './trim-sheet.ts';

const SIZE = 512;
let sheet: PaintedSheet;
beforeAll(() => {
  sheet = paintTrimSheet({ ...DEFAULT_SHEET, size: SIZE }, []);
});

const px = (map: Uint8Array, x: number, y: number, k = 0): number =>
  map[(y * SIZE + x) * 4 + k] ?? -1;

function invalid(fn: () => unknown): Ts23dError {
  try {
    fn();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  throw new Error('expected a Ts23dError');
}

describe('paintTrimSheet: bad input', () => {
  it('rejects a size that is not 512/1024/2048/4096, with a fix', () => {
    const e = invalid(() => paintTrimSheet({ ...DEFAULT_SHEET, size: 300 as 512 }, []));
    expect(e.code).toBe('T3D_RECIPE_INVALID');
    expect(e.fix).toContain('512, 1024, 2048 or 4096');
  });
  it('rejects a non-positive scaleMetres and an out-of-range roughness', () => {
    const flat = { kind: 'flat', roughness: 0.5 } as const;
    expect(
      invalid(() => paintTrimSheet({ seed: 1, strips: { brick: { ...flat, scaleMetres: 0 } } }, []))
        .fix,
    ).toContain('> 0');
    expect(
      invalid(() =>
        paintTrimSheet(
          { seed: 1, strips: { brick: { ...flat, scaleMetres: 1, roughness: 2 } } },
          [],
        ),
      ).code,
    ).toBe('T3D_RECIPE_INVALID');
  });
  it('rejects unknown strips, cells and kinds', () => {
    const r = { kind: 'flat', scaleMetres: 1, roughness: 0.5 } as const;
    expect(
      invalid(() => paintTrimSheet({ seed: 1, strips: { marble: r } as never }, [])).fix,
    ).toContain('brick');
    expect(
      invalid(() => paintTrimSheet({ seed: 1, strips: {}, cells: { mural: r } as never }, [])).code,
    ).toBe('T3D_RECIPE_INVALID');
    expect(
      invalid(() =>
        paintTrimSheet({ seed: 1, strips: { brick: { ...r, kind: 'tiles' as 'flat' } } }, []),
      ).fix,
    ).toContain('bond');
  });
  it('rejects cell image bytes that are not a PNG', () => {
    const e = invalid(() =>
      paintTrimSheet(
        {
          seed: 1,
          size: 512,
          strips: {},
          cells: { sign: { image: new Uint8Array(40) } },
        },
        [],
      ),
    );
    expect(e.fix).toContain('PNG');
  });
});

describe('paintTrimSheet: output', () => {
  it('returns three RGBA8 maps of the requested size', () => {
    expect(sheet.size).toBe(SIZE);
    for (const m of [sheet.albedo, sheet.normal, sheet.orm]) expect(m.length).toBe(SIZE * SIZE * 4);
  });

  it('is deterministic per seed and changes with the seed', () => {
    const again = paintTrimSheet({ ...DEFAULT_SHEET, size: SIZE }, []);
    expect(Bun.hash(again.albedo)).toBe(Bun.hash(sheet.albedo));
    expect(Bun.hash(again.normal)).toBe(Bun.hash(sheet.normal));
    const other = paintTrimSheet({ ...DEFAULT_SHEET, size: SIZE, seed: 2 }, []);
    expect(Bun.hash(other.albedo)).not.toBe(Bun.hash(sheet.albedo));
  });

  it('keeps classic strip albedo greyscale and opaque, so vertex colour tints it', () => {
    const r = stripRect('concrete');
    for (let y = 0; y < r.v1 * SIZE; y += 3)
      for (let x = 0; x < SIZE; x += 7) {
        expect(px(sheet.albedo, x, y, 0)).toBe(px(sheet.albedo, x, y, 1));
        expect(px(sheet.albedo, x, y, 3)).toBe(255);
      }
  });

  it('tiles every strip seamlessly along U (the wrap is no harsher than any interior column)', () => {
    // At 512² a row is 8 texels: too few to tell a seam from the plate joint that falls on it.
    const n = 1024;
    const { albedo } = paintTrimSheet({ ...DEFAULT_SHEET, size: n }, []);
    for (const id of STRIPS) {
      const r = stripRect(id);
      const diff = (a: number, b: number): number => {
        let d = 0;
        for (let y = r.v0 * n; y < r.v1 * n; y++)
          d += Math.abs((albedo[(y * n + a) * 4] ?? 0) - (albedo[(y * n + b) * 4] ?? 0));
        return d;
      };
      let worst = 0;
      for (let x = 1; x < n; x++) worst = Math.max(worst, diff(x, x - 1));
      expect(diff(0, n - 1)).toBeLessThanOrEqual(worst);
    }
  });

  it('carries the pattern to both edges of every strip: UVs map the whole row, so a gutter would show', () => {
    // The share of row a's texels that row b repeats.
    const equal = (id: StripId, a: number, b: number): number => {
      const y0 = stripRect(id).v0 * SIZE;
      let n = 0;
      for (let x = 0; x < SIZE; x++)
        if (
          [0, 1, 2].every((k) => px(sheet.albedo, x, y0 + a, k) === px(sheet.albedo, x, y0 + b, k))
        )
          n++;
      return n / SIZE;
    };
    const h = SIZE * STRIP_H;
    const pairs = [
      [0, 1],
      [1, 2],
      [h - 1, h - 2],
      [h - 2, h - 3],
    ] as const;
    for (const id of ['brick', 'oak', 'gravel', 'cobblestone'] as const)
      for (const [edge, inner] of pairs) expect(equal(id, edge, inner)).toBeLessThan(0.5);
  });

  it('writes outward-facing normals (blue ≥ 128) with real relief on brick', () => {
    let tilted = 0;
    const r = stripRect('brick');
    for (let y = r.v0 * SIZE; y < r.v1 * SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        expect(px(sheet.normal, x, y, 2)).toBeGreaterThanOrEqual(128);
        if (Math.abs(px(sheet.normal, x, y, 0) - 128) > 20) tilted++;
      }
    // v3: an 8 px row at 512² (1/64 of the sheet); ≥ 8 % of its texels tilt by > 20/128.
    expect(tilted).toBeGreaterThan(0.08 * SIZE * (r.v1 - r.v0) * SIZE);
  });

  it('packs ORM: iron is rougher than glass, occlusion dips in mortar', () => {
    const mid = (id: 'iron' | 'glass'): number => {
      const r = stripRect(id);
      return px(sheet.orm, 170, Math.round(((r.v0 + r.v1) / 2) * SIZE), 1);
    };
    expect(mid('iron')).toBeGreaterThan(mid('glass'));
    const b = stripRect('brick');
    let minAo = 255;
    for (let x = 0; x < SIZE; x++)
      minAo = Math.min(minAo, px(sheet.orm, x, (b.v0 + b.v1) * SIZE * 0.5));
    expect(minAo).toBeLessThan(200);
  });

  it('paints every cell, and foliage cells carry an alpha leaf mask', () => {
    for (const id of CELLS) {
      const r = cellRect(id);
      const cx = Math.round(((r.u0 + r.u1) / 2) * SIZE);
      const cy = Math.round(((r.v0 + r.v1) / 2) * SIZE);
      let alpha0 = 0;
      let alpha255 = 0;
      for (let y = r.v0 * SIZE; y < r.v1 * SIZE; y++)
        for (let x = r.u0 * SIZE; x < r.u1 * SIZE; x++) {
          const a = px(sheet.albedo, x, y, 3);
          if (a === 0) alpha0++;
          if (a === 255) alpha255++;
        }
      const foliage = (FOLIAGE_CELLS as readonly string[]).includes(id);
      expect(alpha0 > 0).toBe(foliage);
      expect(alpha255).toBeGreaterThan(0);
      expect(px(sheet.albedo, cx, cy, 3)).toBeGreaterThanOrEqual(0);
    }
  });

  it('stamps a supplied PNG into a cell, top row at world-up (high V)', () => {
    const img = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) img.set(i < 8 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    const s = paintTrimSheet(
      {
        seed: 1,
        size: 512,
        strips: {},
        cells: { sign: { image: encodePng(4, 4, img) } },
      },
      [],
    );
    const r = cellRect('sign');
    const x = Math.round(((r.u0 + r.u1) / 2) * 512);
    const top = Math.round(r.v1 * 512) - 8;
    expect([...s.albedo.subarray((top * 512 + x) * 4, (top * 512 + x) * 4 + 3)]).toEqual([
      255, 0, 0,
    ]);
  });
});

it('decodePng round-trips encodePng', () => {
  const rgba = new Uint8Array(3 * 2 * 4).map((_, i) => (i * 37) & 255);
  const back = decodePng(encodePng(3, 2, rgba));
  expect([back.width, back.height]).toEqual([3, 2]);
  expect([...back.data]).toEqual([...rgba]);
});
