// The raster hero and the path-traced one show the same thin film: lit by the sun alone, both turn
// a heat-tinted metal the same colour. The path tracer once left the film out and drew it grey.

import { describe, expect, it } from 'bun:test';
import type { PerspectiveCamera } from '../camera.ts';
import { type Rig, studioRig } from '../lighting.ts';
import { type Look, OPAQUE } from '../looks.ts';
import { lightSurf } from '../shade-light.ts';
import { evalBsdf, MODE, newLobes, prepare } from './bsdf.ts';
import { newSurf } from './surf.ts';

const TINT: Look = {
  ...OPAQUE,
  iridescence: 1,
  iridescenceIor: 2.2,
  iridescenceThickness: 130,
};
const ALBEDO = [0.54, 0.5, 0.45];
const ROUGH = 0.4;

/** Sun reflected per channel, sun and eye `cos` off the normal on either side: raster, then path. */
function reflected(look: Look, metal: number, cos: number): { raster: number[]; path: number[] } {
  const sin = Math.sqrt(1 - cos * cos);
  const [eye, up] = [
    [-sin, 0, cos],
    [0, 0, 1],
  ];
  const sun: [number, number, number] = [sin, 0, cos];
  const rig: Rig = { ...studioRig(-35), sun, sunColor: [1, 1, 1], exposure: 1 };
  const out = new Float32Array(3);
  const frame = { pos: [0, 0, 0], n: up, geo: up, v: eye, t: [0, 0, 0], b: [0, 0, 0] };
  // `open: 0` leaves the sky and the studio out.
  const lit = { albedo: ALBEDO, occ: 1, rough: ROUGH, metal, sun: 1, open: 0 };
  lightSurf({ ...frame, ...lit }, look, rig, {} as PerspectiveCamera, out);

  const s = newSurf();
  s.n.set(up);
  s.ng.set(up);
  s.albedo.set(ALBEDO);
  s.rough = ROUGH;
  s.metal = metal;
  s.look = look;
  const l = newLobes();
  prepare(s, eye, MODE.spec, 0, l);
  const f = new Float64Array(3);
  evalBsdf(s, l, eye, sun, f);
  // The path tracer also returns light that bounced inside the microfacets (`ms`): take it out.
  return { raster: [...out], path: [...f].map((x, k) => (Math.PI * x) / (l.ms[k] ?? 1)) };
}

describe('iridescence in both renderers', () => {
  it('a heat-tinted metal reflects the sun in the same colour, at every angle', () => {
    for (const cos of [0.95, 0.7, 0.4]) {
      const { raster, path } = reflected(TINT, 1, cos);
      for (const k of [0, 1, 2]) expect((path[k] ?? 0) / (raster[k] ?? 1)).toBeCloseTo(1, 3);
    }
  });

  it('is a tint, not the bare metal', () => {
    const bare = reflected(OPAQUE, 1, 0.95).path;
    const film = reflected(TINT, 1, 0.95).path;
    expect((film[0] ?? 0) / (film[2] ?? 1)).not.toBeCloseTo((bare[0] ?? 0) / (bare[2] ?? 1), 1);
  });
});
