// Ore veins: the fracture faces that are filled, drawn where they cut the surface. Each rock
// triangle the vein crosses is clipped to the band between its two walls, so a vein has a clean edge
// at any mesh density. (Painted into vertex colours 20 cm apart it was an orange smear.) The band
// swells, pinches out and starts again along the crack.

import {
  cross,
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  sub,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { trueBand } from '../_lib/terrain/strip-inset.ts';
import type { FractureNetwork } from './fractures.ts';
import { ORE } from './regolith.ts';

interface Corner {
  readonly p: Vec3;
  readonly n: Vec3;
  /** Distances over the vein's half-width there: [to its face, signed; past the face's end, where a
   * third block begins]. The vein is where |s[0]| ≤ 1 and s[1] ≤ 1. */
  readonly s: readonly [number, number];
}

const between = (a: Corner, b: Corner, k: 0 | 1, wall: number): Corner => {
  const t = (wall - a.s[k]) / (b.s[k] - a.s[k]);
  const mix = (u: Vec3, v: Vec3): Vec3 => [
    u[0] + (v[0] - u[0]) * t,
    u[1] + (v[1] - u[1]) * t,
    u[2] + (v[2] - u[2]) * t,
  ];
  const n = mix(a.n, b.n);
  const l = dmath.norm(n) || 1;
  return {
    p: mix(a.p, b.p),
    n: [n[0] / l, n[1] / l, n[2] / l],
    s: [a.s[0] + (b.s[0] - a.s[0]) * t, a.s[1] + (b.s[1] - a.s[1]) * t],
  };
};

/** The part of a polygon where s[k] · `wall` ≤ `at`: `wall` is the side (±1), `at` how far out it stands. */
export function clip(poly: readonly Corner[], k: 0 | 1, wall: 1 | -1, at = 1): Corner[] {
  const inside = (c: Corner): boolean => c.s[k] * wall <= at;
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const out = inside(a) ? [a] : [];
    return inside(a) === inside(b) ? out : [...out, between(a, b, k, wall * at)];
  });
}

/**
 * The veins on a rock mesh: `width` is the widest half-width, m; `tint` the ore's colour at a
 * point, `edge` 0 in the middle of its band to 1 at the side. Bands sit `lift` m over the rock they are cut from.
 */
export function veinBands(
  rock: Mesh,
  cracks: FractureNetwork,
  rng: Rng,
  o: {
    readonly width: number;
    readonly lift: number;
    readonly tint: (p: Vec3, edge: number) => Vec3;
    /** Bands with a half-width over this, m, are cut down their middle, so that their colour can change
     * towards the edges; a thinner one takes its mean colour, and half the triangles. */
    readonly split: number;
  },
): Mesh {
  const swell = valueNoise(rng.fork('swell'), { scale: 1.1, octaves: 2 });
  const b = new MeshBuilder();
  const P = rock.positions;
  const N = rock.normals;
  const at = (m: Float32Array, v: number): Vec3 => [
    m[v * 3] ?? 0,
    m[v * 3 + 1] ?? 0,
    m[v * 3 + 2] ?? 0,
  ];
  const half = (p: Vec3): number => o.width * Math.max(1e-3, Math.min(1, 0.6 + 1.1 * swell(p)));
  for (let t = 0; t < rock.indices.length; t += 3) {
    const v = [rock.indices[t] ?? 0, rock.indices[t + 1] ?? 0, rock.indices[t + 2] ?? 0];
    const p = v.map((k) => at(P, k));
    const mid = [0, 1, 2].map((c) => p.reduce((s, q) => s + (q[c] ?? 0), 0) / 3);
    cracks.seek([mid[0] ?? 0, mid[1] ?? 0, mid[2] ?? 0]);
    if (cracks.gap > 1.2) continue;
    // Where three blocks meet, up to three veins share the triangle: each ends where the block it
    // does not belong to begins, so they join instead of stopping short of each other.
    const [i0, i1, i2] = [cracks.block, cracks.next, cracks.third];
    const drawn = new Set<string>();
    for (const [near, far, other] of [
      [i0, i1, i2],
      [i0, i2, i1],
      [i1, i2, i0],
    ] as const) {
      if (!cracks.filled(near, far)) continue;
      // Where the vein goes on into neither neighbouring crack it thins out over half a metre.
      const dead = !cracks.filled(near, other) && !cracks.filled(far, other);
      const corners = v.map((k, i): Corner => {
        const q = p[i] ?? [0, 0, 0];
        const end = cracks.side(q, near, other);
        const w = half(q) * (dead ? Math.max(0.04, Math.min(1, -end / 0.5)) : 1);
        return {
          p: q,
          n: at(N, k),
          s: [cracks.side(q, near, far) / w, end / w],
        };
      });
      const band = clip(clip(clip(corners, 0, 1), 0, -1), 1, 1);
      if (Math.max(...p.map(half)) <= o.split) {
        // Every corner of a whole band is on its edge: tinted there, the ore would be all stain.
        const flat = band.map((c): Corner => ({ ...c, s: [MEAN_EDGE, c.s[1]] }));
        if (flat.length >= 3) fan(b, flat, drawn, o);
        continue;
      }
      for (const side of [1, -1] as const) {
        const half = clip(band, 0, side, 0);
        if (half.length >= 3) fan(b, half, drawn, o);
      }
    }
  }
  return ribbonUV(b.build(), ORE, trueBand(0.3), rng.fork('grain'));
}

/** Where across a band its colour is the band's mean (0 the middle, 1 the edge). */
const MEAN_EDGE = 0.6;

/** A wall through a corner leaves a hair of a triangle nobody sees, m². */
const OFFCUT = 1e-5;

function area(a?: Corner, b?: Corner, c?: Corner): number {
  if (!a || !b || !c) return 0;
  const n = cross(sub(b.p, a.p), sub(c.p, a.p));
  return dmath.norm(n) / 2;
}

/** A clipped polygon as triangles, `lift` m over the rock. Two veins can cut a triangle to the same
 *  piece: `drawn` holds the pieces it has, so the ore there is drawn once. */
function fan(
  b: MeshBuilder,
  band: readonly Corner[],
  drawn: Set<string>,
  o: { readonly lift: number; readonly tint: (p: Vec3, edge: number) => Vec3 },
): void {
  const spot = (i: number): string => (band[i]?.p ?? []).map((v) => Math.round(v * 1e4)).join();
  const fresh = band.slice(2).flatMap((_, k) => {
    const key = [spot(0), spot(k + 1), spot(k + 2)].sort().join(' ');
    if (drawn.has(key) || area(band[0], band[k + 1], band[k + 2]) < OFFCUT) return [];
    drawn.add(key);
    return [k + 1];
  });
  if (fresh.length === 0) return;
  const ids = band.map((c) => {
    return b.vertex({
      p: [c.p[0] + c.n[0] * o.lift, c.p[1] + c.n[1] * o.lift, c.p[2] + c.n[2] * o.lift],
      n: c.n,
      uv: [0, 0],
      color: o.tint(c.p, Math.abs(c.s[0])),
    });
  });
  for (const i of fresh) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
}
