import { expect, it } from 'bun:test';
import { envRadiance } from './lighting.ts';

// A glossy upright wall mirrors the horizon: a step there draws every ripple of its normal map as a patch
// with hard edges (the band of the litter bin, the foot of the hydrant). The path tracer's sky has none.
it('the studio has no step at the horizon, however smooth the surface', () => {
  for (const rough of [0, 0.2, 0.33, 0.5, 0.62])
    for (const k of [0, 1, 2]) {
      const step = Math.abs(envRadiance(0, rough, k) - envRadiance(-1e-6, rough, k));
      expect([rough, step < 0.01]).toEqual([rough, true]);
    }
});
