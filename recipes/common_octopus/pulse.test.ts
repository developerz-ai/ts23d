// The mantle pulse moves what sits on the mantle with it (D620): papillae bound with only the mantle
// bones stood still while the rib joints breathed the skin under them, so they sank in at inflation
// and hovered off the surface at contraction. Linear-blend skinning with the clip's scale keys,
// evaluated here because the QA clip sampler reads rotation and translation only.

import { describe, expect, it } from 'bun:test';
import {
  type Clip,
  type CompiledAsset,
  dmath,
  type Mesh,
  SKIN_INFLUENCES,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { common_octopus } from './common_octopus.ts';

const lod0: CompiledAsset = compiled(common_octopus, 0);
const bones = lod0.skeleton?.bones ?? [];
const meshOf = (name: string): Mesh => {
  const m = lod0.parts.find((p) => p.name === name)?.mesh;
  if (!m?.joints || !m.weights) throw new Error(`no skinned part ${name}`);
  return m;
};
const pulse = (lod0.clips ?? []).find((c) => c.name === 'mantle_pulse');

/** A joint's scale at `time`, linear between keys (what glTF LINEAR does). */
function scaleAt(clip: Clip, bone: string, time: number): readonly number[] {
  const tr = clip.tracks.find((x) => 'bone' in x && x.bone === bone && x.path === 'scale');
  if (!tr) return [1, 1, 1];
  let i = 0;
  while (i < tr.times.length - 2 && (tr.times[i + 1] ?? 0) <= time) i++;
  const t0 = tr.times[i] ?? 0;
  const u = Math.min(1, Math.max(0, (time - t0) / ((tr.times[i + 1] ?? 1) - t0)));
  return [0, 1, 2].map((k) => {
    const a = tr.values[i * 3 + k] ?? 1;
    return a + ((tr.values[(i + 1) * 3 + k] ?? 1) - a) * u;
  });
}

/** Displacement of vertex v under the clip's scale keys (the pulse has no other tracks). */
function moved(m: Mesh, v: number, scales: readonly (readonly number[])[]): number[] {
  const out = [0, 0, 0];
  for (let s = 0; s < SKIN_INFLUENCES; s++) {
    const w = m.weights?.[v * SKIN_INFLUENCES + s] ?? 0;
    const j = m.joints?.[v * SKIN_INFLUENCES + s] ?? 0;
    const h = bones[j]?.head;
    if (w === 0 || !h) continue;
    for (let k = 0; k < 3; k++) {
      const d = (m.positions[v * 3 + k] ?? 0) - (h[k] ?? 0);
      out[k] = (out[k] ?? 0) + w * ((scales[j]?.[k] ?? 1) - 1) * d;
    }
  }
  return out;
}

const SEAT = 0.004; // a papilla vertex within 4 mm of a skin vertex sits on it

/** Skin vertices bucketed in SEAT-sized cells, so a lookup reads only the 27 cells around a point. */
function cells(body: Mesh): Map<string, number[]> {
  const grid = new Map<string, number[]>();
  for (let b = 0; b < body.positions.length / 3; b++) {
    const key = [0, 1, 2].map((k) => Math.floor((body.positions[b * 3 + k] ?? 0) / SEAT)).join();
    const list = grid.get(key);
    if (list) list.push(b);
    else grid.set(key, [b]);
  }
  return grid;
}

/** Papilla vertices seated on breathing skin, each with the nearest skin vertex under it. */
function seated(pap: Mesh, body: Mesh): [number, number][] {
  const ribs = new Set(bones.flatMap((b, i) => (b.name.startsWith('rib_') ? [i] : [])));
  const breathes = (v: number): boolean =>
    [0, 1, 2, 3].some(
      (s) => ribs.has(body.joints?.[v * 4 + s] ?? -1) && (body.weights?.[v * 4 + s] ?? 0) > 0.05,
    );
  const grid = cells(body);
  const out: [number, number][] = [];
  for (let v = 0; v < pap.positions.length / 3; v += 5) {
    const c = [0, 1, 2].map((k) => Math.floor((pap.positions[v * 3 + k] ?? 0) / SEAT));
    let best = SEAT * SEAT;
    let under = -1;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const key = [(c[0] ?? 0) + dx, (c[1] ?? 0) + dy, (c[2] ?? 0) + dz].join();
          for (const b of grid.get(key) ?? []) {
            let d = 0;
            for (let k = 0; k < 3; k++) {
              const e = (body.positions[b * 3 + k] ?? 0) - (pap.positions[v * 3 + k] ?? 0);
              d += e * e;
            }
            if (d < best || (d === best && b < under)) [best, under] = [d, b];
          }
        }
    if (under >= 0 && breathes(under)) out.push([v, under]);
  }
  return out;
}

describe('mantle pulse', () => {
  it('carries the papillae with the skin under them through the whole clip (D620)', () => {
    if (!pulse) throw new Error('no mantle_pulse clip');
    const body = meshOf('body');
    const pap = meshOf('papillae');
    const pairs = seated(pap, body);
    // Enough of the mantle's studs sit on breathing skin for the numbers to mean something.
    expect(pairs.length).toBeGreaterThan(200);
    const gaps: number[] = [];
    let skinMoves = 0;
    for (let f = 0; f <= 32; f++) {
      const t = (f / 32) * pulse.seconds;
      const scales = bones.map((b) => scaleAt(pulse, b.name, t));
      for (const [v, b] of pairs) {
        const p = moved(pap, v, scales);
        const s = moved(body, b, scales);
        skinMoves = Math.max(skinMoves, dmath.hypot(s[0] ?? 0, s[1] ?? 0, s[2] ?? 0));
        gaps.push(
          dmath.hypot(
            (p[0] ?? 0) - (s[0] ?? 0),
            (p[1] ?? 0) - (s[1] ?? 0),
            (p[2] ?? 0) - (s[2] ?? 0),
          ),
        );
      }
    }
    // The skin under the studs breathes at all: identity rib scales would zero both sides and pass.
    expect(skinMoves).toBeGreaterThan(0.005); // measured 9.4 mm
    gaps.sort((a, b) => a - b);
    const mean = gaps.reduce((t, g) => t + g, 0) / gaps.length;
    // Measured: mean 0.1 mm, 95th percentile 0.3 mm; a few studs differ from the skin by up to
    // 3.8 mm where a 4th and 5th influence nearly tie and the two keep different ones. Bound with
    // the mantle bones only: mean 2.9 mm, 95th percentile 8 mm, worst 9.4 mm.
    expect(mean).toBeLessThan(0.0003);
    expect(gaps[Math.floor(gaps.length * 0.95)] ?? Infinity).toBeLessThan(0.001);
    expect(gaps.at(-1) ?? Infinity).toBeLessThan(0.005);
  });
});
