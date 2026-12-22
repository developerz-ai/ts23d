// Shadow rays: how much of the sun or sky reaches a point along a direction, per channel. Opaque
// surfaces block it; thin see-through surfaces let it by (their own tint is the path's business).
// A hair or fur card passes the light its fibres scatter forward, (1 − F₀)² · √albedo per channel
// (hair.ts's TT lobe at normal incidence), where its strands are: a card stands for a clump of
// translucent fibres, not a sheet of card. Its strands are alpha-tested at the finest mip, as
// drawn: the camera footprint's coverage-preserving mip thickens thin strands into a solid card
// (or drops them), so a shadow changed with the camera's distance. Fully opaque, card-sized shadows were dark specks
// all over a sparse coat once the noise-aware denoiser kept lighting detail (D475).

import { ALPHA_CUT } from '../alpha-mips.ts';
import type { Scene } from '../scene.ts';
import { type SheetTextures, sample } from '../texture.ts';
import { SRGB_LUT, sampleSet } from '../texture-sets.ts';
import type { HitFilter, PathBvh } from './bvh.ts';
import { CLS } from './classes.ts';

/** Hair's F₀ (hair.ts: schlick(0.046, …)): the share each fibre wall reflects instead of passing. */
const FIBRE = (1 - 0.046) * (1 - 0.046);
/** Below this in every channel a shadow ray counts as blocked (stop walking the BVH). */
const DARK = 1e-3;

/**
 * Multiplies the transmittance from `o` along unit `d` into `t` (3 channels, start it at 1).
 * Returns false when an opaque surface blocks the light outright (`t` is then meaningless).
 */
export type ShadowPass = (o: ArrayLike<number>, d: ArrayLike<number>, t: Float64Array) => boolean;

/** Albedo texel × vertex colour of a cutout card at (u, v), alpha-tested at mip 0, into `c`. */
function strandAt(
  scene: Scene,
  tex: SheetTextures,
  t: number,
  b1: number,
  b2: number,
  c: Float32Array,
): boolean {
  const I = scene.indices;
  const U = scene.uvs;
  const C = scene.colors;
  const b0 = 1 - b1 - b2;
  const ia = I[t * 3] ?? 0;
  const ib = I[t * 3 + 1] ?? 0;
  const ic = I[t * 3 + 2] ?? 0;
  const u = (U[ia * 2] ?? 0) * b0 + (U[ib * 2] ?? 0) * b1 + (U[ic * 2] ?? 0) * b2;
  const v = (U[ia * 2 + 1] ?? 0) * b0 + (U[ib * 2 + 1] ?? 0) * b1 + (U[ic * 2 + 1] ?? 0) * b2;
  const set = scene.sets[(scene.texSet[t] ?? 0) - 1];
  if (set) sampleSet(set.albedo, 0, u, v, SRGB_LUT, c);
  else sample(tex.albedo, 0, u, v, c);
  if ((c[3] ?? 1) < ALPHA_CUT) return false;
  for (let k = 0; k < 3; k++)
    c[k] =
      (c[k] ?? 1) *
      ((C[ia * 3 + k] ?? 1) * b0 + (C[ib * 3 + k] ?? 1) * b1 + (C[ic * 3 + k] ?? 1) * b2);
  return true;
}

/** Most strands a ray can cross before every channel is under DARK, white fibres (74), and room. */
const MOST = 80;
/** The strands the current ray has crossed, by slot, and √albedo per channel of each. */
const slots = new Int32Array(MOST);
const roots = new Float64Array(MOST * 3);

/**
 * The shadow-ray query of a world. `opaqueAt` is the camera's alpha test (foliage cards keep it:
 * leaves are opaque to light). Deterministic: a product of floats depends on its order, so the
 * strands are multiplied in the tree's slot order, whatever order the ray met them in.
 */
export function shadowPass(
  bvh: PathBvh,
  scene: Scene,
  tex: SheetTextures,
  cls: Uint8Array,
  opaqueAt: HitFilter,
): ShadowPass {
  const c = new Float32Array(4);
  let n = 0;
  /** What is left of white light behind the strands met so far, brightest channel last checked. */
  const left = new Float64Array(3);
  const stops: HitFilter = (t, b1, b2, slot) => {
    const k = cls[t];
    if (k === CLS.thin) return false;
    if (k !== CLS.hair) return opaqueAt(t, b1, b2, slot);
    if (!strandAt(scene, tex, t, b1, b2, c)) return false;
    let at = n;
    while (at > 0 && (slots[at - 1] ?? 0) > slot) at--;
    slots.copyWithin(at + 1, at, n);
    roots.copyWithin((at + 1) * 3, at * 3, n * 3);
    slots[at] = slot;
    n++;
    let most = 0;
    for (let i = 0; i < 3; i++) {
      const r = Math.sqrt(Math.max(0, Math.min(1, c[i] ?? 0)));
      roots[at * 3 + i] = r;
      left[i] = (left[i] ?? 0) * FIBRE * r;
      most = Math.max(most, left[i] ?? 0);
    }
    // Clearly dark in any order; a product within rounding of DARK is settled in slot order.
    return most < DARK * 0.999;
  };
  return (o, d, t) => {
    n = 0;
    left.fill(1);
    if (bvh.occluded(o, d, Infinity, stops)) return false;
    for (let s = 0; s < n; s++) {
      let most = 0;
      for (let i = 0; i < 3; i++) {
        t[i] = (t[i] ?? 0) * FIBRE * (roots[s * 3 + i] ?? 0);
        most = Math.max(most, t[i] ?? 0);
      }
      if (most < DARK) return false;
    }
    return true;
  };
}
