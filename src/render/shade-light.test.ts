// The layers of the light model against one sun: what stands in its way dims every one of them alike.

import { describe, expect, it } from 'bun:test';
import type { PerspectiveCamera } from './camera.ts';
import { studioRig } from './lighting.ts';
import { type Look, OPAQUE } from './looks.ts';
import { lightSurf } from './shade-light.ts';

const rig = studioRig(-35);
const cam = {} as PerspectiveCamera;

/** Green radiance of a dark surface facing the sun and the eye, `sun` of it visible. */
function seen(sun: number, look: Partial<Look>): number {
  const out = new Float32Array(3);
  const L = [...rig.sun];
  const surface = { pos: [0, 0, 0], n: L, geo: L, v: L, t: [0, 0, 0], b: [0, 0, 0] };
  const stuff = { albedo: [0.02, 0.02, 0.02], occ: 1, rough: 0.9, metal: 0, sun, open: 1 };
  lightSurf({ ...surface, ...stuff }, { ...OPAQUE, ...look }, rig, cam, out);
  return out[1] ?? 0;
}

describe('clearcoat', () => {
  const coat = (sun: number): number =>
    seen(sun, { clearcoat: 1, clearcoatRoughness: 0.05 }) - seen(sun, {});

  it('its sun highlight fades through a soft shadow, as the surface under it does', () => {
    const full = coat(1) - coat(0);
    expect(full).toBeGreaterThan(1);
    // It was whole at 1 % of the sun and gone at 0: a hard edge inside every penumbra.
    for (const sun of [0.01, 0.25, 0.5]) expect((coat(sun) - coat(0)) / full).toBeCloseTo(sun, 3);
  });
});
