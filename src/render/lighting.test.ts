import { describe, expect, it } from 'bun:test';
import { dmath } from '../core/index.ts';
import { envRadiance, toSrgb8 } from './lighting.ts';

describe('envRadiance', () => {
  it('a polished reflection sees the horizon line; a rough one sees a soft blur', () => {
    const contrast = (rough: number): number =>
      envRadiance(0.02, rough, 1) - envRadiance(-0.05, rough, 1);
    expect(contrast(0)).toBeGreaterThan(0.4);
    expect(contrast(1)).toBeLessThan(0.1);
  });

  it('stays positive and bounded everywhere', () => {
    for (let rz = -1; rz <= 1; rz += 0.05)
      for (const rough of [0, 0.3, 1])
        for (let k = 0; k < 3; k++) {
          const v = envRadiance(rz, rough, k);
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThan(1.2);
        }
  });
});

describe('toSrgb8', () => {
  it('black for what is not light, white past 1', () => {
    for (const v of [Number.NaN, -1, -0, 0, -Infinity]) expect(toSrgb8(v)).toBe(0);
    for (const v of [1, 1.5, 1e9, Infinity]) expect(toSrgb8(v)).toBe(255);
  });

  it('is the sRGB curve, rounded: every byte round-trips, and so do values between', () => {
    const encode = (v: number): number =>
      Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * dmath.pow(v, 1 / 2.4) - 0.055) * 255);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      expect(toSrgb8(c <= 0.04045 ? c / 12.92 : dmath.pow((c + 0.055) / 1.055, 2.4))).toBe(i);
    }
    for (let i = 0; i < 20000; i++) expect(toSrgb8(i / 20011)).toBe(encode(i / 20011));
  });
});
