// Ore veins: the fracture faces that are filled, drawn where they cut the surface. Each rock
// triangle the vein crosses is clipped to the band between its two walls, so a vein has a clean edge
// at any mesh density. (Painted into vertex colours 20 cm apart it was an orange smear.) The band
// swells, pinches out and starts again along the crack.

import { type Mesh, MeshBuilder, type Rng, type Vec3, valueNoise } from '@developerz.ai/ts23d';
import { projectStripUV, trueBand } from '../_lib/terrain/strip-inset.ts';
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
  return {
    p: mix(a.p, b.p),
    n: mix(a.n, b.n),
    s: [a.s[0] + (b.s[0] - a.s[0]) * t, a.s[1] + (b.s[1] - a.s[1]) * t],
  };
};

/** The part of a polygon on the inner side of the wall s[k] = `wall` (±1). */
export function clip(poly: readonly Corner[], k: 0 | 1, wall: 1 | -1): Corner[] {
  const inside = (c: Corner): boolean => c.s[k] * wall <= 1;
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const out = inside(a) ? [a] : [];
    return inside(a) === inside(b) ? out : [...out, between(a, b, k, wall)];
  });
}

/**
 * The veins on a rock mesh: `width` is the widest half-width, m; `tint` the ore's colour at a
 * point. Bands sit `lift` m over the rock they are cut from.
 */
export function veinBands(
  rock: Mesh,
  cracks: FractureNetwork,
  rng: Rng,
  o: { readonly width: number; readonly lift: number; readonly tint: (p: Vec3) => Vec3 },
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
      if (band.length < 3) continue;
      fan(b, band, o);
    }
  }
  return projectStripUV(b.build(), ORE, trueBand(0.5));
}

/** A clipped polygon as triangles, `lift` m over the rock. */
function fan(
  b: MeshBuilder,
  band: readonly Corner[],
  o: { readonly lift: number; readonly tint: (p: Vec3) => Vec3 },
): void {
  const ids = band.map((c) => {
    return b.vertex({
      p: [c.p[0] + c.n[0] * o.lift, c.p[1] + c.n[1] * o.lift, c.p[2] + c.n[2] * o.lift],
      n: c.n,
      uv: [0, 0],
      color: o.tint(c.p),
    });
  });
  for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
}
