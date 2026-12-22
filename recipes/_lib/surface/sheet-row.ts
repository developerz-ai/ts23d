// One project material painted from a function of real metres: `at(x, y)` says relief, tone, stains,
// roughness and metal at a spot, and every texel is computed once. The painting fits the part of
// the row the sheet really shows (sheet-map.ts), so rows of one board continue each other.

import { type CustomStripId, defineMaterial, tex } from '@developerz.ai/ts23d';
import { clamp01 } from './noise.ts';
import { MARGIN } from './sheet-map.ts';

/** What a painter says about one spot; colour is `tone` through a ramp, then two stains over it. */
export interface Spot {
  /** Relief 0..1, times the material's depth. */
  readonly h: number;
  readonly tone: number;
  readonly a: number;
  readonly b: number;
  readonly rough: number;
  readonly metal?: number;
}

export interface RowSpec {
  readonly id: string;
  readonly row: number;
  /** Metres before the row repeats along the grain. */
  readonly span: number;
  /** Metres the row covers across the grain. */
  readonly band: number;
  /** Where the row starts on the surface it is part of. */
  readonly y0?: number;
  /** Metres of relief. */
  readonly depth: number;
  readonly ramp: readonly (readonly [number, string])[];
  readonly stains: readonly [string, string];
  readonly description: string;
  at(x: number, y: number): Spot;
}

type Layers = Readonly<Record<'h' | 'tone' | 'a' | 'b' | 'rough' | 'metal', Float32Array>>;

/** One sheet row. Every texel is computed once and shared by the layers read from it. */
export function sheetRow(o: RowSpec): CustomStripId {
  const seen = new WeakMap<object, Layers>();
  const layersOf = (c: { w: number; h: number; metresU: number; metresV: number }): Layers => {
    const hit = seen.get(c);
    if (hit) return hit;
    const blank = (): Float32Array => new Float32Array(c.w * c.h);
    const l = { h: blank(), tone: blank(), a: blank(), b: blank(), rough: blank(), metal: blank() };
    for (let j = 0; j < c.h; j++)
      for (let i = 0; i < c.w; i++) {
        const s = o.at(
          (((i + 0.5) * c.metresU) / c.w) % o.span,
          (((j + 0.5) / c.h - MARGIN) / (1 - 2 * MARGIN)) * o.band + (o.y0 ?? 0),
        );
        const k = j * c.w + i;
        l.h[k] = s.h;
        l.tone[k] = clamp01(s.tone);
        l.a[k] = clamp01(s.a);
        l.b[k] = clamp01(s.b);
        l.rough[k] = clamp01(s.rough);
        l.metal[k] = s.metal ?? 0;
      }
    seen.set(c, l);
    return l;
  };
  const layer = (k: keyof Layers): ReturnType<typeof tex.fn> =>
    tex.fn((x, y, c) => {
      const i = Math.min(c.w - 1, Math.floor((x / c.metresU) * c.w));
      const j = Math.min(c.h - 1, Math.floor((y / c.metresV) * c.h));
      return layersOf(c)[k][j * c.w + i] ?? 0;
    }, k);
  return defineMaterial({
    id: o.id,
    row: o.row,
    scaleMetres: o.band / (1 - 2 * MARGIN),
    spanMetres: o.span,
    roughness: 0.7,
    description: o.description,
    graph: tex.material({
      height: layer('h'),
      depth: o.depth,
      albedo: layer('tone').ramp(o.ramp).mix(o.stains[0], layer('a')).mix(o.stains[1], layer('b')),
      roughness: layer('rough'),
      metalness: layer('metal'),
    }),
  });
}
