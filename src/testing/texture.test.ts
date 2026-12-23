import { describe, expect, it } from 'bun:test';
import { dmath, Ts23dError } from '../core/index.ts';
import { DEFAULT_SHEET, paintTrimSheet, STRIP_H, stripRow } from '../material/index.ts';
import {
  assertNoBleed,
  assertTileable,
  assertValueRange,
  type Image,
  type SheetMaps,
} from './index.ts';

const run = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    return e instanceof Ts23dError ? `${e.code} ${e.message} fix: ${e.fix}` : `non-ts23d ${e}`;
  }
  return 'passed';
};

/** A 128×16 strip: `wrap` = one full sine period across U (tiles); otherwise a ramp (seam). */
const strip = (wrap: boolean): Image => {
  const w = 128;
  const h = 16;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = wrap ? 128 + 100 * dmath.sin((2 * Math.PI * x) / w) : 20 + (x / w) * 200;
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
  return { width: w, height: h, data };
};

const SIZE = 1024;
const H = SIZE * STRIP_H;

/** A flat sheet: every strip one grey (albedo), roughness 0.5, metalness 0, normals straight up. */
const sheet = (grey = 128): SheetMaps & { albedo: Uint8Array; orm: Uint8Array } => {
  const n = SIZE * SIZE;
  const albedo = new Uint8Array(n * 4);
  const normal = new Uint8Array(n * 4);
  const orm = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    albedo.set([grey, grey, grey, 255], i * 4);
    normal.set([128, 128, 255, 255], i * 4);
    orm.set([255, 128, 0, 255], i * 4);
  }
  return { size: SIZE, albedo, normal, orm };
};

describe('texture assertions — failure cases first', () => {
  it('assertTileable fails a ramp (hard seam at the wrap), with the jump', () => {
    expect(run(() => assertTileable(strip(false)))).toContain(
      'left↔right jumps 198.0 vs 1.6 inside',
    );
  });

  it('assertNoBleed fails when a strip gutter holds another strip’s texels', () => {
    const s = sheet();
    // Strip 2 is dark and runs one row too far, into strip 3.
    s.albedo.fill(30, 2 * H * SIZE * 4, (3 * H + 1) * SIZE * 4);
    expect(run(() => assertNoBleed(s))).toContain('albedo strip row 3: pixel row 48');
  });

  it('assertNoBleed reads every column of a row, and its alpha', () => {
    // A 4096² sheet with two strips: the second's first row copies the first's in 7 columns of 8.
    const size = 4096;
    const h = size * STRIP_H;
    const albedo = new Uint8Array(size * h * 2 * 4).fill(128);
    albedo.fill(30, 0, h * size * 4);
    for (let x = 0; x < size; x++)
      if (x % 8 !== 0) albedo.fill(30, (h * size + x) * 4, (h * size + x) * 4 + 4);
    const part = run(() => assertNoBleed({ size, albedo }, { strips: 2 }));
    expect(part).toContain(`albedo strip row 1: pixel row ${h}`);
    // One colour all over: only the cutout of strip 2 runs into strip 3.
    const s = sheet();
    for (let i = 2 * H * SIZE; i < (3 * H + 1) * SIZE; i++) s.albedo[i * 4 + 3] = 0;
    expect(run(() => assertNoBleed(s))).toContain('albedo strip row 3: pixel row 48');
  });

  it('assertNoBleed compares a row of a plain sheet with a few others, not with all of them', () => {
    let rows = 0;
    class Counted extends Uint8Array {
      override subarray(begin?: number, end?: number) {
        rows++;
        return super.subarray(begin, end) as this;
      }
    }
    // Two strips of a 4096² sheet, both one grey, their edges `off` levels darker: every row inside
    // is as far from an edge as every other, so none can be left early.
    const size = 4096;
    const h = size * STRIP_H;
    for (const off of [1, 3]) {
      const albedo = new Counted(size * h * 2 * 4).fill(128);
      for (let y = 0; y < 2 * h; y++)
        if (y % h < h / 8 || y % h >= h - h / 8)
          albedo.fill(128 - off, y * size * 4, (y + 1) * size * 4);
      rows = 0;
      const verdict = run(() => assertNoBleed({ size, albedo }, { strips: 2 }));
      expect(verdict.includes('T3D_QA_BLEED')).toBe(off === 3);
      expect(rows).toBeGreaterThan(0);
      expect(rows).toBeLessThan(4 * 2 * h);
    }
  });

  it('assertNoBleed reads the strips it is asked about, not the whole sheet', () => {
    let rows = 0;
    class Counted extends Uint8Array {
      override subarray(begin?: number, end?: number) {
        rows++;
        return super.subarray(begin, end) as this;
      }
    }
    const albedo = new Counted(SIZE * SIZE * 4).fill(128);
    expect(run(() => assertNoBleed({ size: SIZE, albedo }, { strips: 2 }))).toBe('passed');
    expect(rows).toBeGreaterThan(0);
    // Two strips and the one beside them, each row against two others.
    expect(rows).toBeLessThan(4 * 3 * H);
  });

  it('assertNoBleed compares the two rows of a 128 px strip, and refuses strips of one row', () => {
    const size = 128;
    const albedo = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) albedo.fill(y < 6 ? 30 : 128, y * size * 4, (y + 1) * size * 4);
    expect(run(() => assertNoBleed({ size, albedo }))).toBe('passed');
    albedo.fill(30, 6 * size * 4, 7 * size * 4);
    expect(run(() => assertNoBleed({ size, albedo }))).toContain('albedo strip row 3: pixel row 6');
    const small = run(() => assertNoBleed({ size: 64, albedo: new Uint8Array(64 * 64 * 4) }));
    expect(small).toContain('T3D_ASSERT_INPUT');
    expect(small).toContain('128');
  });

  it('assertNoBleed measures levels a channel, as `tolerance` says', () => {
    // Every channel `by` levels off at the edge of strip 3, which is what strip 2 is painted with.
    const edge = (by: number): SheetMaps => {
      const s = sheet();
      s.albedo.fill(200, 0);
      s.albedo.fill(200 - by, 2 * H * SIZE * 4, (3 * H + 1) * SIZE * 4);
      return { size: SIZE, albedo: s.albedo };
    };
    expect(run(() => assertNoBleed(edge(2)))).toBe('passed');
    expect(run(() => assertNoBleed(edge(3)))).toContain('albedo strip row 3: pixel row 48');
    expect(run(() => assertNoBleed(edge(3), { tolerance: 3 }))).toBe('passed');
  });

  it('assertNoBleed fails a real sheet laid out one pixel row off', () => {
    const s = paintTrimSheet({ ...DEFAULT_SHEET, size: 512 }, []);
    const albedo = new Uint8Array(s.albedo);
    albedo.set(s.albedo.subarray(0, -512 * 4), 512 * 4);
    expect(run(() => assertNoBleed({ size: 512, albedo }))).toContain('T3D_QA_BLEED');
  });

  it('assertValueRange fails a coal-black strip, a mirror, a half-metal and a flipped normal', () => {
    const s = sheet();
    const rubber = stripRow('rubber');
    const band = (px: Uint8Array, k: number, v: number): void => {
      for (let i = rubber * H * SIZE; i < (rubber + 1) * H * SIZE; i++) px[i * 4 + k] = v;
    };
    for (const k of [0, 1, 2]) band(s.albedo, k, 8);
    band(s.orm, 1, 2);
    band(s.orm, 2, 128);
    if (s.normal) band(s.normal, 2, 60);
    const r = run(() => assertValueRange(s, { strips: ['rubber'] }));
    expect(r).toContain("'rubber' (row 20): mean albedo 8 outside 30–240");
    expect(r).toContain('a mirror');
    expect(r).toContain('half-metal');
    expect(r).toContain('point into the surface');
  });

  it('assertValueRange refuses an unknown strip id instead of counting it as checked', () => {
    const r = run(() => assertValueRange(sheet(), { strips: ['rubber', 'rubbr'] }));
    expect(r).toContain('T3D_ASSERT_INPUT');
    expect(r).toContain("'rubbr'");
  });
});

describe('texture assertions — passing cases', () => {
  it('assertNoBleed passes the painted sheet, and a strip with a line of its own at its edge', () => {
    const s = paintTrimSheet({ ...DEFAULT_SHEET, size: 512 }, []);
    expect(run(() => assertNoBleed(s))).toBe('passed');
    const lined = sheet();
    lined.albedo.fill(30, 3 * H * SIZE * 4, (3 * H + 1) * SIZE * 4);
    expect(run(() => assertNoBleed(lined))).toBe('passed');
  });

  it('assertNoBleed passes a clean sheet of any size, down to rows of two pixels', () => {
    for (const size of [512, 256, 128]) {
      const albedo = new Uint8Array(size * size * 4).fill(128);
      expect([size, run(() => assertNoBleed({ size, albedo }))]).toEqual([size, 'passed']);
    }
  });

  it('a periodic strip tiles; a clean sheet has no bleed and plausible values', () => {
    expect(assertTileable(strip(true))).toBeLessThan(3);
    expect(run(() => assertNoBleed(sheet()))).toBe('passed');
    expect(assertValueRange(sheet())).toBeGreaterThan(20);
    expect(assertValueRange(sheet(), { strips: ['rubber', 'rubber'] })).toBe(2);
  });
});
