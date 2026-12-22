// From traced film to finished picture, in steps a crew of threads does together (steps.ts):
// denoise the asset's layer and the floor's shadow, compose them (asset + backdrop × (floor share ×
// shadow + backdrop share)), then the shared tone curve and sRGB.

import { tone, toSrgb8 } from '../lighting.ts';
import { sharedF32, sharedU8 } from '../shared.ts';
import { type DenoiseLayers, denoiseLayers, denoiseSteps } from './denoise.ts';
import { type ShadowLayers, shadowLayers, shadowSteps } from './denoise-shadow.ts';
import { backdrop, type Film, spatialVariance } from './film.ts';
import { overRows, type Step } from './steps.ts';

/** The picture, and the layers its steps share. */
export interface Print {
  /** Linear radiance before tone mapping, 3 per pixel. */
  readonly linear: Float32Array;
  /** RGBA8, sRGB, opaque. */
  readonly rgba: Uint8Array;
  /** Scratch of the denoise; absent when it is off. */
  readonly filter?: {
    readonly asset: DenoiseLayers;
    readonly shadow: ShadowLayers;
    /** Stands in for the variance a film of one sample per pixel cannot measure. */
    readonly spatial?: Float32Array;
  };
}

export const newPrint = (width: number, height: number, spp: number, denoise: boolean): Print => ({
  linear: sharedF32(width * height * 3),
  rgba: sharedU8(width * height * 4),
  ...(denoise
    ? {
        filter: {
          asset: denoiseLayers(width, height),
          shadow: shadowLayers(width, height),
          ...(spp > 1 ? {} : { spatial: sharedF32(width * height) }),
        },
      }
    : {}),
});

const bg = new Float64Array(3);

/** Rows y0…y1 of the picture from the (denoised) asset layer and shadow ratios. */
function compose(
  f: Film,
  color: Float32Array,
  shadow: Float32Array,
  p: Print,
  y0: number,
  y1: number,
): void {
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < f.width; x++) {
      const i = y * f.width + x;
      const off = (f.floor[i] ?? 0) * (shadow[i] ?? 1) + (f.back[i] ?? 0);
      // The asset covers most of a hero: its pixels show no backdrop, so do not work one out.
      if (off > 0) backdrop(x / f.width, y / f.height, bg);
      for (let k = 0; k < 3; k++) {
        const c = color[i * 3 + k] ?? 0;
        p.linear[i * 3 + k] = off > 0 ? c + (bg[k] ?? 0) * off : c;
        p.rgba[i * 4 + k] = toSrgb8(tone(p.linear[i * 3 + k] ?? 0));
      }
      p.rgba[i * 4 + 3] = 255;
    }
}

/** Every step from the traced film `f` to the picture `p`. */
export function developSteps(f: Film, p: Print): Step[] {
  const { height } = f;
  const { filter: s } = p;
  if (!s) return [overRows(height, (y0, y1) => compose(f, f.color, f.shadow, p, y0, y1))];
  const { spatial } = s;
  const asset = denoiseSteps(spatial ? { ...f, variance: spatial } : f, s.asset);
  const floor = shadowSteps(f.width, height, f.shadow, f.floor, s.shadow);
  // The two filters share no layer, so their steps go side by side.
  const both = Array.from({ length: Math.max(asset.steps.length, floor.steps.length) }, (_, i) =>
    overRows(height, (y0, y1) => {
      asset.steps[i]?.run(y0, y1);
      floor.steps[i]?.run(y0, y1);
    }),
  );
  return [
    ...(spatial ? [overRows(height, (y0, y1) => spatialVariance(f, spatial, y0, y1))] : []),
    ...both,
    overRows(height, (y0, y1) => compose(f, asset.out, floor.out, p, y0, y1)),
  ];
}
