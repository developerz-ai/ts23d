// A roof is laid from many batches and mended for years. Failure first: every slate was one red times a
// factor between 0.7 and 1, so from any distance the hall, its porch and its towers wore a single red.

import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { TEAM } from '../_lib/rts/style.ts';
import { rts_barracks, rts_barracks_damaged } from './rts_barracks.ts';

/** Area of `m` by the colour of its upward faces: [value over the team red, is it still that red]. */
function tones(m: Mesh): { readonly area: number; readonly k: number; readonly red: boolean }[] {
  const out: { area: number; k: number; red: boolean }[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    if ((m.normals[(ids[0] ?? 0) + 2] ?? 0) < 0.4) continue;
    const at = (v: number, k: number): number => m.positions[v + k] ?? 0;
    const [a = 0, b = 0, c = 0] = ids;
    // Plan area is enough: every face of one slope is foreshortened alike.
    const area =
      Math.abs(
        (at(b, 0) - at(a, 0)) * (at(c, 1) - at(a, 1)) -
          (at(b, 1) - at(a, 1)) * (at(c, 0) - at(a, 0)),
      ) / 2;
    const [r, g] = [0, 1].map((k) => ids.reduce((s, v) => s + (m.colors[v + k] ?? 0), 0) / 3);
    out.push({ area, k: (r ?? 0) / TEAM[0], red: (g ?? 0) < 0.25 * (r ?? 0) });
  }
  return out;
}

/** Share of the slates that are no longer team red, and the spread of value among those that are. */
function mix(m: Mesh): { readonly mended: number; readonly spread: number } {
  const all = tones(m);
  const total = all.reduce((s, x) => s + x.area, 0);
  const red = all.filter((x) => x.red);
  const of = red.reduce((s, x) => s + x.area, 0);
  const mean = red.reduce((s, x) => s + x.k * x.area, 0) / of;
  const spread = Math.sqrt(red.reduce((s, x) => s + (x.k - mean) * (x.k - mean) * x.area, 0) / of);
  return { mended: 1 - of / total, spread: spread / mean };
}

describe('the roof', () => {
  for (const asset of [rts_barracks, rts_barracks_damaged])
    for (const part of ['roof_l', 'roof_r', 'porch_roof', 'tower_l_cap'])
      it(`${asset.name} ${part}: slates of many tones, a few mended`, () => {
        const m = compiled(asset, 0).parts.find((p) => p.name === part)?.mesh;
        if (!m) throw new Error(`no ${part}`);
        const { mended, spread } = mix(m);
        expect(spread).toBeGreaterThan(0.12);
        expect(mended).toBeGreaterThan(0.04);
        // Still the faction's roof.
        expect(mended).toBeLessThan(0.2);
      });
});
