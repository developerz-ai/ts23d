import { describe, expect, it } from 'bun:test';
import { dmath } from '../core/index.ts';
import { NATURE_LIBRARY } from './nature.ts';
import { SAND_RIPPLED } from './nature-ground.ts';
import { createCanvas } from './paint/canvas.ts';
import { HOUSE_STRIPS } from './paint/default-sheet.ts';
import { sobelNormals } from './paint/normal.ts';
import { cavityOcclusion, packAlbedo } from './paint/orm.ts';
import { paintStrip } from './paint/strip.ts';
import type { StripRecipe } from './paint/types.ts';
import { NATURE_STRIPS, spanOf } from './trim-sheet.ts';

// One metre of each nature strip at the 4096² house density along V (64 px per scaleMetres).
function paint(id: (typeof NATURE_STRIPS)[number]) {
  const r = HOUSE_STRIPS[id] as StripRecipe;
  const w = Math.round((4096 / spanOf(id)) * 1);
  const c = createCanvas(w, 64, 1, r.scaleMetres, true);
  paintStrip(c, r, 99);
  return c;
}

describe('nature library', () => {
  it('fails a flat strip: every nature strip has relief (mean normal tilt ≥ 1°)', () => {
    for (const id of NATURE_STRIPS) {
      const n = sobelNormals(paint(id));
      let s = 0;
      for (let i = 0; i < n.length; i += 4)
        s += dmath.hypot(((n[i] ?? 0) - 127.5) / 127.5, ((n[i + 1] ?? 0) - 127.5) / 127.5);
      const deg = (dmath.asin(s / (n.length / 4)) * 180) / Math.PI;
      if (deg < 1) throw new Error(`${id} is flat: ${deg.toFixed(2)}°`);
    }
  });

  it('keeps albedo in a plausible sRGB band and roughness varied', () => {
    for (const id of NATURE_STRIPS) {
      const c = paint(id);
      const a = packAlbedo(c, cavityOcclusion(c));
      let sum = 0;
      for (let i = 0; i < a.length; i += 4)
        sum += ((a[i] ?? 0) + (a[i + 1] ?? 0) + (a[i + 2] ?? 0)) / 3;
      const mean = sum / (a.length / 4);
      expect([id, mean > 25 && mean < 245]).toEqual([id, true]);
      const r = [...c.rough];
      expect([id, Math.max(...r) - Math.min(...r) > 0.02]).toEqual([id, true]);
    }
  });

  it('documents every strip with a description and a source', () => {
    for (const id of NATURE_STRIPS) {
      expect(NATURE_LIBRARY[id].description?.length ?? 0).toBeGreaterThan(10);
      expect(NATURE_LIBRARY[id].sources?.length ?? 0).toBeGreaterThan(0);
    }
  });
});

describe('sand', () => {
  /** How alike the tone is 6 cm further along U and along V: −1..1. */
  function alike(r: StripRecipe): { u: number; v: number } {
    const c = createCanvas(1024, 64, 1, r.scaleMetres, true);
    paintStrip(c, r, 99);
    const a = packAlbedo(c, cavityOcclusion(c));
    const at = (x: number, y: number): number => a[(y * c.w + (x % c.w)) * 4] ?? 0;
    const [du, dv] = [Math.round(0.06 * c.w), Math.round((0.06 / r.scaleMetres) * c.h)];
    const near = (dx: number, dy: number): number => {
      let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
      for (let y = 0; y + dy < c.h; y++)
        for (let x = 0; x < c.w; x++) {
          const [p, q] = [at(x, y), at(x + dx, y + dy)];
          n++;
          sa += p;
          sb += q;
          saa += p * p;
          sbb += q * q;
          sab += p * q;
        }
      return (n * sab - sa * sb) / Math.sqrt((n * saa - sa * sa) * (n * sbb - sb * sb));
    };
    return { u: near(du, 0), v: near(0, dv) };
  }

  it('lies flat by default: nothing runs along V, where lines read as boards on the ground', () => {
    const { u, v } = alike(HOUSE_STRIPS.sand as StripRecipe);
    expect(Math.abs(u)).toBeLessThan(0.2);
    expect(Math.abs(v)).toBeLessThan(0.2);
  });

  it('keeps the wind ripples as a material of their own', () => {
    expect(SAND_RIPPLED.id).toBe('sand_rippled');
    const rippled = { ...(HOUSE_STRIPS.sand as StripRecipe), graph: SAND_RIPPLED.graph };
    expect(alike(rippled).v).toBeGreaterThan(0.4);
  });
});
