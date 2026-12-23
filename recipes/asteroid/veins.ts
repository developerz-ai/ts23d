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
import { bare, type Corner, clip, type Piece } from './vein-pieces.ts';

/** What a vein asks of the cracks it fills. */
export type Cracks = Pick<
  FractureNetwork,
  'seek' | 'gap' | 'block' | 'next' | 'third' | 'filled' | 'side'
>;

/**
 * The veins on a rock mesh: `width` is the widest half-width, m; `tint` the ore's colour at a
 * point, `edge` 0 in the middle of its band to 1 at the side. Bands sit `lift` m over the rock they are cut from.
 */
export function veinBands(
  rock: Mesh,
  cracks: Cracks,
  rng: Rng,
  o: {
    readonly width: number;
    readonly lift: number;
    readonly tint: (p: Vec3, edge: number) => Vec3;
    /** Bands with a half-width over this, m, are cut down their middle, so that their colour can change
     * towards the edges; a thinner one takes its mean colour, and half the triangles. */
    readonly split: number;
    /** Pieces smaller than this are left out, m². */
    readonly scrap: number;
    /** The rock's outward direction at a point, the same for every triangle that meets there. */
    readonly out: (p: Vec3) => Vec3;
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
    const veins = (
      [
        [i0, i1, i2],
        [i0, i2, i1],
        [i1, i2, i0],
      ] as const
    ).filter(([near, far]) => cracks.filled(near, far));
    if (veins.length === 0) continue;
    /** The widest half-width each vein has at the triangle's corners, tapered as it is drawn, m. */
    const widest = veins.map(() => 0);
    const corners = v.map((k, i): Corner => {
      const q = p[i] ?? [0, 0, 0];
      const n1 = o.out(q);
      const s = veins.flatMap(([near, far, other], own) => {
        // Where the vein goes on into neither neighbouring crack it thins out over half a metre.
        const dead = !cracks.filled(near, other) && !cracks.filled(far, other);
        const end = cracks.side(q, near, other);
        // Where the skin runs along the crack instead of across it, the filling would crop out as a
        // broad patch: the band keeps its width on the skin.
        const lean = cracks.side([q[0] + n1[0], q[1] + n1[1], q[2] + n1[2]], near, far);
        const along = lean - cracks.side(q, near, far);
        const across = Math.max(0.2, Math.sqrt(Math.max(0, 1 - along * along)));
        const w = half(q) * across * (dead ? Math.max(0.04, Math.min(1, -end / 0.5)) : 1);
        widest[own] = Math.max(widest[own] ?? 0, w);
        return [cracks.side(q, near, far) / w, end / w];
      });
      return { p: q, n: at(N, k), s };
    });
    const drawn: number[] = [];
    veins.forEach(([near, far], own) => {
      const band = clip(clip(clip(corners, 2 * own, 1), 2 * own, -1), 2 * own + 1, 1);
      if (band.length < 3) return;
      const vein = [near, far].sort((a, c) => a - c).join();
      const piece: Piece = { vein, own, band, drawn };
      // Every corner of a whole band is on its edge: tinted there, the ore would be all stain.
      if ((widest[own] ?? 0) <= o.split) fan(b, piece, o, MEAN_EDGE);
      else fan(b, piece, o);
    });
  }
  return ribbonUV(b.build(), ORE, trueBand(0.3), rng.fork('grain'));
}

/** Where across a band its colour is the band's mean (0 the middle, 1 the edge). */
const MEAN_EDGE = 0.6;

/** Narrower than this, m, a piece of ore is a hair no screen shows, however long it is. */
const HAIR = 1e-3;

/** Whether a triangle of ore, as it is drawn, is worth it. */
function seen([a, b, c]: readonly (Vec3 | undefined)[], scrap: number): boolean {
  if (!a || !b || !c) return false;
  const twice = dmath.norm(cross(sub(b, a), sub(c, a)));
  const long = Math.max(...[sub(b, a), sub(c, b), sub(a, c)].map((e) => dmath.norm(e)));
  return twice / 2 >= scrap && twice >= HAIR * long;
}

/** A vein's band on one triangle, `lift` m over the rock, less what the veins drawn there before it
 * cover. With no `edge` it is cut down its middle and coloured by how near its side each corner is. */
function fan(
  b: MeshBuilder,
  { own, band, drawn }: Piece,
  o: {
    readonly lift: number;
    readonly scrap: number;
    readonly tint: (p: Vec3, edge: number) => Vec3;
  },
  edge?: number,
): void {
  const halves =
    edge === undefined ? [clip(band, 2 * own, 1, 0), clip(band, 2 * own, -1, 0)] : [band];
  let shows = false;
  for (const poly of halves.flatMap((half) => bare(half, drawn))) {
    const up = poly.map(
      (c): Vec3 => [c.p[0] + c.n[0] * o.lift, c.p[1] + c.n[1] * o.lift, c.p[2] + c.n[2] * o.lift],
    );
    const shown = poly
      .slice(2)
      .flatMap((_, k) => (seen([up[0], up[k + 1], up[k + 2]], o.scrap) ? [k + 1] : []));
    if (shown.length === 0) continue;
    shows = true;
    const ids = poly.map((c, i) =>
      b.vertex({
        p: up[i] ?? c.p,
        n: c.n,
        uv: [0, 0],
        color: o.tint(c.p, edge ?? Math.abs(c.s[2 * own] ?? 0)),
      }),
    );
    for (const i of shown) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  }
  // A band too small to draw leaves its ground to the next one.
  if (shows) drawn.push(own);
}
