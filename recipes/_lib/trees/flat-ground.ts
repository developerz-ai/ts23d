// Flat ground on a painted strip, without stretch marks. A strip band is a few metres tall and does not
// repeat, so V has to fold from band to band; set per vertex, a triangle that crosses a fold gets nearly
// the same V at both ends and draws the texture out into planks (the "streaked ribbon" of the city
// block's edge road). Here the ground is cut along every fold first: V runs straight inside each piece.

import {
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type StripId,
  spanOf,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { STRIP_INSET } from '../terrain/strip-inset.ts';

export interface FlatGround {
  readonly z: number;
  readonly strip: StripId;
  /** Metres across Y one band covers. */
  readonly band: number;
  /** Magnification of the strip along X, to keep its texels square under a taller band. */
  readonly bigger: number;
  readonly color: Vec3;
}

/** A corner this near a fold, metres, counts as on it and stays where it is: cut there, it would leave a
 *  sliver. The strip's own padding takes what lies past. */
const HAIR = 1e-3;

/** The part of a convex polygon with `side`·(y − at) ≥ 0. Whether a corner is on the fold is asked of the
 *  corner alone, so two polygons that share a side cut it alike. */
function cut(poly: readonly Vec2[], at: number, side: 1 | -1): Vec2[] {
  const out: Vec2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const [da, db] = [a, b].map((p) => (Math.abs(p[1] - at) <= HAIR ? 0 : side * (p[1] - at)));
    if (da === undefined || db === undefined) return;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0))
      out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), at]);
  });
  return out;
}

const area = (p: readonly Vec2[]): number =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length] ?? a;
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;

/** Convex counter-clockwise polygons laid flat on `o.strip`, facing up. */
export function flatGround(polys: readonly (readonly Vec2[])[], o: FlatGround): Mesh {
  const r = stripRect(o.strip);
  const perMetre = (r.u1 - r.u0) / (spanOf(o.strip) * o.bigger);
  const mb = new MeshBuilder();
  for (const poly of polys) {
    const ys = poly.map((p) => p[1]);
    // (A touch under the hair of `cut`: a band too many comes to nothing there, one too few is a gap.)
    const [low, high] = [Math.min(...ys) + 0.999 * HAIR, Math.max(...ys) - 0.999 * HAIR];
    const start = Math.floor(low / o.band);
    // The first band whatever its height: a strip that lies within a hair of a fold is all of it there.
    for (let n = start; n === start || n * o.band < high; n++) {
      const piece = cut(cut(poly, n * o.band, 1), (n + 1) * o.band, -1);
      if (piece.length < 3 || area(piece) < 1e-9) continue;
      const ids = piece.map(([x, y]) => {
        const t = y / o.band - n;
        const v = STRIP_INSET + (n % 2 === 0 ? t : 1 - t) * (1 - 2 * STRIP_INSET);
        return mb.vertex({
          p: [x, y, o.z],
          n: [0, 0, 1],
          uv: [r.u0 + x * perMetre, r.v0 + (r.v1 - r.v0) * v],
          color: o.color,
        });
      });
      for (let k = 1; k + 1 < ids.length; k++) mb.tri(ids[0] ?? 0, ids[k] ?? 0, ids[k + 1] ?? 0);
    }
  }
  return mappedOnto(mb.build(), o.strip);
}
