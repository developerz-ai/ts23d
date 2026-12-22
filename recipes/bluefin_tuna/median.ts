// A median fin up close: a lens plate with its rays raised as low ridges, a trailing edge frayed
// into nicks, and normals that follow both.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import {
  curve3,
  even,
  mixRgb,
  noise,
  type PlateSpec,
  plate,
  smooth,
} from '../_lib/body-plan-kit.ts';
import { COLOUR } from './colour.ts';
import { SKIN as FIN, toBand } from './material.ts';

export type Lod = 0 | 1 | 2;
export const span = (lod: Lod, links: number): number[] =>
  even(0, 0.99, lod === 0 ? 10 : lod === 1 ? 5 : links);
export const chord: readonly [number, number, number] = [14, 8, 4];

/**
 * A median fin: a lens plate on the midplane. Up close it carries its rays as low ridges running
 * root to tip on both faces, and a trailing edge frayed into small nicks (seeded per fin), pale and
 * rough where the membrane has torn back between the rays.
 */
export const median = (
  lod: Lod,
  lead: readonly Vec3[],
  trail: readonly Vec3[],
  thick: number,
  color: PlateSpec['color'],
  seed = 0,
  rays = 0,
): Mesh => {
  const [l, t] = [curve3(lead), curve3(trail)];
  const fray = (u: number): number =>
    lod === 2
      ? 0
      : 0.09 * smooth(0.15, 0.4, u) * dmath.pow(Math.max(0, noise(u * 34, seed, 31) - 0.42), 1.2);
  const us = lod === 0 ? even(0, 0.99, 28) : span(lod, 1);
  const sides = lod === 0 && rays > 0 ? 30 : chord[lod];
  const m = plate({
    lead: l,
    // Nicks: the trailing edge pulls back toward the leading one where the membrane is torn.
    trail: (u) => {
      const [a, b] = [l(u), t(u)];
      const k = fray(u);
      return [b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k, b[2] + (a[2] - b[2]) * k];
    },
    thick: (u) => thick * dmath.pow(1 - u, 0.9) + 0.0012,
    us,
    sides,
    normal: [0, 1, 0],
    strip: FIN,
    color: (p, n, u, c) => {
      // Rays read as fine dark lines fanning root to tip, membrane lighter between them.
      const ray =
        lod < 2 && rays > 0 ? dmath.pow(Math.max(0, dmath.cos(c * Math.PI * rays)), 6) : 0;
      const lined = mixRgb(
        color(p, n, u, c),
        COLOUR.groove,
        0.45 * ray * (1 - smooth(0.6, 0.9, u)),
      );
      // The thin trailing margin lets light through: paler, and torn back to pale where frayed.
      const margin = mixRgb(lined, COLOUR.steel, 0.35 * smooth(0.82, 0.97, c));
      return mixRgb(
        margin,
        COLOUR.scratch,
        0.7 * smooth(0.75, 0.98, c) * smooth(0, 0.015, fray(u)),
      );
    },
  });
  const ridged = lod === 0 && rays > 0 ? rayRidges(m, us, sides, rays) : m;
  return toBand(ridged, (i) => {
    const ring = sides + 1;
    const r = Math.min(us.length - 1, Math.floor(i / ring));
    const c = 0.5 + 0.5 * dmath.cos(((i % ring) / sides) * Math.PI * 2);
    return [
      'fin',
      'edge',
      Math.max(smooth(0.85, 1, c) * smooth(0.6, 0.95, us[r] ?? 0), fray(us[r] ?? 0) * 30),
    ];
  });
};

/** Raise `rays` low ridges across the chord on both faces of a lens plate (rows of sides + 1). */
function rayRidges(m: Mesh, us: readonly number[], sides: number, rays: number): Mesh {
  const positions = new Float32Array(m.positions);
  const ring = sides + 1;
  for (let i = 0; i < us.length * ring; i++) {
    const a = ((i % ring) / sides) * Math.PI * 2;
    // Near the tip the chord is too short to hold a ridge without folding: they fade out.
    const fade = 1 - smooth(0.55, 0.85, us[Math.floor(i / ring)] ?? 1);
    const c = 0.5 + 0.5 * dmath.cos(a);
    // Rays fan from the root: each face swells by a share of its own thickness over a ray and
    // dips between rays, so the ridges fade with the lens toward both edges and the tip.
    const y = positions[i * 3 + 1] ?? 0;
    positions[i * 3 + 1] =
      y * (1 + 0.28 * fade * dmath.cos(c * Math.PI * rays) * dmath.sin(Math.PI * c));
  }
  return { ...m, positions, normals: lensNormals(positions, m.indices, us.length, sides) };
}

/**
 * Normals of a ridged lens plate, as `plate`/`loft` build them: area-weighted face normals (the
 * winding is already outward), the seam column shared, and on the two sharp edges (sin a = 0) the
 * normal laid in the plate (the midplane is y = 0, so its y part is dropped).
 */
function lensNormals(
  P: Float32Array,
  indices: Uint32Array,
  rows: number,
  sides: number,
): Float32Array {
  const ring = sides + 1;
  const acc = new Float64Array(P.length);
  const push = (v: number, f: readonly number[]): void => {
    for (let k = 0; k < 3; k++) acc[v * 3 + k] = (acc[v * 3 + k] ?? 0) + (f[k] ?? 0);
  };
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] ?? 0, indices[t + 1] ?? 0, indices[t + 2] ?? 0];
    const u = [0, 1, 2].map((k) => (P[b * 3 + k] ?? 0) - (P[a * 3 + k] ?? 0));
    const v = [0, 1, 2].map((k) => (P[c * 3 + k] ?? 0) - (P[a * 3 + k] ?? 0));
    const f = [
      (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
      (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
      (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
    ];
    for (const w of [a, b, c]) {
      push(w, f);
      // The seam column is one column twice: both copies share the normal.
      const j = w < rows * ring ? w % ring : -1;
      if (j === 0) push(w + sides, f);
      if (j === sides) push(w - sides, f);
    }
  }
  const out = new Float32Array(P.length);
  for (let w = 0; w < P.length / 3; w++) {
    const j = w % ring;
    const edge = w < rows * ring && Math.abs(dmath.sin((j / sides) * Math.PI * 2)) <= 1e-6;
    const n = [acc[w * 3] ?? 0, edge ? 0 : (acc[w * 3 + 1] ?? 0), acc[w * 3 + 2] ?? 0];
    const l = dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0) || 1;
    for (let k = 0; k < 3; k++) out[w * 3 + k] = (n[k] ?? 0) / l;
  }
  return out;
}
